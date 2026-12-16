"use client";

import { apiClient } from "@/lib/api-client";
import { formatCurrency, formatQuantity } from "@/lib/format-currency";
import { PRICE_TYPE_LABELS, PRICE_TYPES, type PriceType } from "@/lib/order-calculator/price-types";
import { defaultInfoText, DEFAULT_DOC_TYPE } from "@/lib/quote-document";
import { toast } from "@/lib/toast";
import type {
  CreateQuoteRequest,
  Customer,
  Product,
  Quote,
  QuoteCalcExtra,
  QuoteExtraKind,
  QuoteExtraRequest,
  QuotePreview,
} from "@/lib/types";
import { Plus, Settings2, X } from "lucide-react";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";

const num = (s: string): number => {
  const v = Number(String(s).replace(",", "."));
  return Number.isFinite(v) ? v : 0;
};
const optNum = (s: string): number | undefined => (s.trim() === "" ? undefined : num(s));
const pct = (v: number | null | undefined) => (v == null ? "—" : `${Math.round(v * 100)}%`);

type DraftItem = {
  productId: string;
  productName: string;
  channel: PriceType;
  quantity: string;
  manualPrice: string;
  docLabel: string;
  docDetail: string;
  docOptions: string[];
};

/** Conceptos fijos del paso 3, en el orden del Excel. "Otros" admite varias filas. */
const STANDARD_EXTRAS: { kind: Exclude<QuoteExtraKind, "OTROS">; concept: string; unit: string; hourly: boolean; charged: boolean; help: string }[] = [
  { kind: "TRANSPORTE", concept: "Transporte", unit: "viaje", hourly: false, charged: true, help: "Costo y precio del traslado." },
  { kind: "SALSAS", concept: "Salsas", unit: "pote", hourly: false, charged: true, help: "Cada unidad es un pote. El pote, la etiqueta y la bolsa se suman solos en Packaging." },
  { kind: "TABLA_REGALO", concept: "Tabla de regalo (la paga el cliente)", unit: "unidad", hourly: false, charged: true, help: "Se cobra al costo, como un presente de Alumo. Su packaging se suma solo en Packaging." },
  { kind: "PERSONAL", concept: "Personal adicional", unit: "hs", hourly: false, charged: true, help: "Cargar solo si hace falta." },
  { kind: "HORAS_EXTRA", concept: "Horas extra cobradas al cliente", unit: "hs-hombre", hourly: true, charged: true, help: "El costo es la tarifa operativa por hora. Para cobrar otro precio, escribilo en “Precio unit.”." },
  { kind: "HORAS_EQUIPO", concept: "Horas del equipo en el evento (no se cobran)", unit: "hs-hombre", hourly: true, charged: false, help: "No suma al precio. Muestra cuánta estructura usa el evento." },
];

type StdRow = { qty: string; cost: string; price: string };
type OtherRow = { concept: string; qty: string; unit: string; cost: string; price: string };
const emptyStd = (): Record<string, StdRow> =>
  Object.fromEntries(STANDARD_EXTRAS.map((e) => [e.kind, { qty: "", cost: "", price: "" }]));

const sectionTitle: React.CSSProperties = { marginBottom: 4 };
const stepHelp: React.CSSProperties = { fontSize: 12, color: "var(--ha-text-3)", marginBottom: 10 };
const cell: React.CSSProperties = { width: "100%", minWidth: 70 };

export function QuoteFormModal({
  lineId,
  quote,
  products,
  customers,
  onClose,
  onSaved,
  onOpenSettings,
  settingsVersion,
}: {
  lineId: string;
  quote: Quote | null;
  products: Product[];
  customers: Customer[];
  onClose: () => void;
  onSaved: () => void;
  onOpenSettings: () => void;
  /** Cambia cuando se guardan los parámetros de packaging: fuerza recalcular. */
  settingsVersion: number;
}) {
  const editing = quote != null;

  // Paso 1
  const [customerId, setCustomerId] = useState(quote?.customerId ?? "");
  const [clientName, setClientName] = useState(quote?.clientName ?? "");
  const [eventDate, setEventDate] = useState(quote?.eventDate ? quote.eventDate.slice(0, 10) : "");
  const [saleType, setSaleType] = useState(quote?.saleType ?? "");
  const [people, setPeople] = useState(quote?.peopleCount != null ? String(quote.peopleCount) : "");
  const [channel, setChannel] = useState<PriceType>(quote?.channel ?? "catering");
  const [extraPct, setExtraPct] = useState(quote?.extraPct ? String(Math.round(quote.extraPct * 1000) / 10) : "");

  // Paso 2
  const [items, setItems] = useState<DraftItem[]>(
    quote?.items.map((i) => ({
      productId: i.productId,
      productName: i.product?.name ?? "—",
      channel: i.channel,
      quantity: String(i.quantity),
      manualPrice: i.manualPrice != null ? String(i.manualPrice) : "",
      docLabel: i.docLabel ?? "",
      docDetail: i.docDetail ?? "",
      docOptions: i.docOptions ?? [],
    })) ?? [],
  );
  const [newProductId, setNewProductId] = useState("");
  const [newQty, setNewQty] = useState("");
  const [textIndex, setTextIndex] = useState<number | null>(null);

  // Paso 3
  const [std, setStd] = useState<Record<string, StdRow>>(() => {
    const base = emptyStd();
    for (const e of quote?.extras ?? []) {
      if (e.section !== "AGREGADO" || !base[e.kind]) continue;
      base[e.kind] = { qty: String(e.quantity), cost: String(e.unitCost), price: e.manualPrice != null ? String(e.manualPrice) : "" };
    }
    return base;
  });
  const [activeKinds, setActiveKinds] = useState<string[]>(
    STANDARD_EXTRAS.filter((d) => (quote?.extras ?? []).some((e) => e.section === "AGREGADO" && e.kind === d.kind)).map((d) => d.kind),
  );
  const [others, setOthers] = useState<OtherRow[]>(
    (quote?.extras ?? [])
      .filter((e) => e.section === "AGREGADO" && e.kind === "OTROS")
      .map((e) => ({ concept: e.concept, qty: String(e.quantity), unit: e.unit, cost: String(e.unitCost), price: e.manualPrice != null ? String(e.manualPrice) : "" })),
  );

  // Paso 4
  const [packagingManual, setPackagingManual] = useState<Record<string, string>>(
    Object.fromEntries(Object.entries(quote?.packagingManual ?? {}).map(([k, v]) => [k, String(v)])),
  );

  // Paso 5
  const [discount, setDiscount] = useState(quote?.discountPct ? String(Math.round(quote.discountPct * 1000) / 10) : "");
  const [finalPrice, setFinalPrice] = useState(quote?.totalOverride ? String(Number(quote.totalOverride)) : "");

  // Para el cliente (PDF / imagen)
  const [menuName, setMenuName] = useState(quote?.menuName ?? "");
  const [validityDays, setValidityDays] = useState(String(quote?.validityDays ?? 7));
  const [depositPct, setDepositPct] = useState(String(Math.round((quote?.depositPct ?? 0.5) * 100)));
  const [infoLines, setInfoLines] = useState(quote?.infoLines && quote.infoLines.trim() ? quote.infoLines : defaultInfoText(quote?.docType ?? DEFAULT_DOC_TYPE));

  const [showPack, setShowPack] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [preview, setPreview] = useState<QuotePreview | null>(null);
  const [calculating, setCalculating] = useState(false);

  const productsById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  // Arma lo que se manda al servidor. Es lo mismo para calcular (vista previa) y para guardar.
  const buildRequest = (): CreateQuoteRequest & { _validItemIdx: number[] } => {
    const validItemIdx: number[] = [];
    const reqItems = items.flatMap((it, idx) => {
      const qty = num(it.quantity);
      if (!(qty > 0)) return [];
      validItemIdx.push(idx);
      return [
        {
          productId: it.productId,
          channel: it.channel,
          quantity: qty,
          manualPrice: num(it.manualPrice) > 0 ? num(it.manualPrice) : undefined,
          docLabel: it.docLabel.trim() || undefined,
          docDetail: it.docDetail.trim() || undefined,
          docOptions: it.docOptions.map((o) => o.trim()).filter(Boolean),
        },
      ];
    });
    const extras: QuoteExtraRequest[] = [];
    for (const def of STANDARD_EXTRAS) {
      const row = std[def.kind];
      if (!(num(row.qty) > 0)) continue;
      extras.push({ kind: def.kind, quantity: num(row.qty), unitCost: optNum(row.cost), manualPrice: def.charged ? optNum(row.price) : undefined });
    }
    for (const o of others) {
      if (!(num(o.qty) > 0)) continue;
      extras.push({ kind: "OTROS", concept: o.concept.trim() || undefined, quantity: num(o.qty), unit: o.unit.trim() || undefined, unitCost: optNum(o.cost), manualPrice: optNum(o.price) });
    }
    const manual: Record<string, number> = {};
    for (const [k, v] of Object.entries(packagingManual)) if (v.trim() !== "") manual[k] = num(v);
    return {
      _validItemIdx: validItemIdx,
      businessLineId: lineId,
      customerId: customerId || undefined,
      clientName: clientName || undefined,
      eventDate: eventDate || undefined,
      saleType: saleType || undefined,
      peopleCount: num(people) > 0 ? Math.round(num(people)) : undefined,
      channel,
      extraPct: num(extraPct) / 100,
      discountPct: num(discount) / 100,
      totalOverride: num(finalPrice) > 0 ? num(finalPrice) : 0,
      extras,
      packagingManual: manual,
      menuName: menuName.trim(),
      validityDays: validityDays ? Number(validityDays) : undefined,
      depositPct: depositPct !== "" ? Number(depositPct) / 100 : undefined,
      infoLines,
      items: reqItems,
    };
  };

  // Vista previa: el servidor hace la cuenta (la misma que al guardar).
  const previewKey = JSON.stringify({ settingsVersion, ...buildRequest(), menuName: undefined, infoLines: undefined, validityDays: undefined, depositPct: undefined, clientName: undefined, eventDate: undefined, customerId: undefined, saleType: undefined });
  const seq = useRef(0);
  useEffect(() => {
    const my = ++seq.current;
    const req = buildRequest();
    if (req.items.length === 0) {
      setPreview(null);
      setCalculating(false);
      return;
    }
    setCalculating(true);
    const t = setTimeout(async () => {
      try {
        const { _validItemIdx, ...payload } = req;
        void _validItemIdx;
        const res = await apiClient.previewQuote(payload);
        if (my === seq.current) setPreview(res);
      } catch (e) {
        if (my === seq.current) toast.error(e instanceof Error ? e.message : "No se pudo calcular el presupuesto");
      } finally {
        if (my === seq.current) setCalculating(false);
      }
    }, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewKey]);

  const validIdx = buildRequest()._validItemIdx;
  const lineFor = (draftIndex: number) => {
    const k = validIdx.indexOf(draftIndex);
    return k >= 0 ? preview?.lines[k] : undefined;
  };
  const agregadoFor = (kind: string, nth = 0): QuoteCalcExtra | undefined =>
    preview?.agregados.filter((a) => a.kind === kind)[nth];
  const othersWithQty = others.map((o, i) => ({ o, i })).filter(({ o }) => num(o.qty) > 0);

  const addItem = () => {
    if (!newProductId) { toast.error("Elegí un producto"); return; }
    if (!(num(newQty) > 0)) { toast.error("Ingresá una cantidad mayor a 0"); return; }
    const product = productsById.get(newProductId);
    setItems((prev) => [...prev, { productId: newProductId, productName: product?.name ?? "—", channel, quantity: newQty, manualPrice: "", docLabel: "", docDetail: "", docOptions: [] }]);
    setNewProductId("");
    setNewQty("");
  };
  const patchItem = (i: number, patch: Partial<DraftItem>) => setItems((prev) => prev.map((it, idx) => (idx === i ? { ...it, ...patch } : it)));
  const removeItem = (i: number) => { setItems((prev) => prev.filter((_, idx) => idx !== i)); setTextIndex(null); };

  // Aviso al abrir un presupuesto guardado: si con los precios y costos de hoy da otro total, se avisa una sola vez.
  const savedTotal = quote?.totals.total;
  const [drift, setDrift] = useState<number | null>(null);
  const driftChecked = useRef(false);
  useEffect(() => {
    if (!editing || !preview || driftChecked.current || savedTotal == null) return;
    driftChecked.current = true;
    if (Math.abs(preview.totals.total - savedTotal) > 1) setDrift(preview.totals.total);
  }, [editing, preview, savedTotal]);

  const handleSubmit = async () => {
    const { _validItemIdx, ...payload } = buildRequest();
    void _validItemIdx;
    if (items.length === 0) { toast.error("Agregá al menos un producto"); return; }
    if (payload.items.length !== items.length) { toast.error("Todos los productos necesitan una cantidad mayor a 0"); return; }
    setSubmitting(true);
    try {
      if (editing && quote) {
        const { businessLineId: _b, ...rest } = payload;
        void _b;
        await apiClient.updateQuote(quote.id, rest);
        toast.success("Presupuesto actualizado");
      } else {
        await apiClient.createQuote(payload);
        toast.success("Presupuesto creado");
      }
      onSaved();
    } catch (e) {
      toast.error(e instanceof Error && e.message ? e.message : "Error al guardar el presupuesto");
    } finally {
      setSubmitting(false);
    }
  };

  const t = preview?.totals;
  const costKnown = !!t && t.costComplete;
  const profitClass = !costKnown ? "qf-profit--na" : t!.status === "PIERDE" ? "qf-profit--bad" : t!.status === "BAJA" ? "qf-profit--low" : "qf-profit--ok";
  const productsMissingCost = (preview?.lines ?? []).filter((l) => !(l.unitCost && l.unitCost > 0)).map((l) => l.name);
  const missingPackCost = preview?.packagingMeta.some((m) => m.missingCost) ?? false;
  const stdVisible = STANDARD_EXTRAS.filter((d) => activeKinds.includes(d.kind));
  const stdHidden = STANDARD_EXTRAS.filter((d) => !activeKinds.includes(d.kind));
  const addKind = (kind: string) => {
    setActiveKinds((prev) => [...prev, kind]);
    setStd((prev) => ({ ...prev, [kind]: { ...prev[kind], qty: prev[kind].qty || "1" } }));
  };
  const removeKind = (kind: string) => {
    setActiveKinds((prev) => prev.filter((k) => k !== kind));
    setStd((prev) => ({ ...prev, [kind]: { qty: "", cost: "", price: "" } }));
  };

  return (
    <div className="ha-modal-backdrop" onClick={onClose}>
      <div className="ha-modal qf-modal" onClick={(e) => e.stopPropagation()}>
        <div className="ha-modal__head">
          <span className="ha-modal__title">{editing ? "Editar presupuesto" : "Nuevo presupuesto"}</span>
          <button className="ha-iconbtn" onClick={onClose} aria-label="Cerrar"><X size={18} /></button>
        </div>

        <div className="ha-modal__body">
          {drift != null && (
            <div className="qf-card" style={{ borderColor: "var(--ha-amber)", background: "var(--ha-amber-soft)", fontSize: 13 }}>
              Con los precios y costos de hoy este presupuesto da <b>{formatCurrency(drift)}</b>; lo guardaste en <b>{formatCurrency(savedTotal)}</b>. Si guardás, se actualiza con los valores de hoy.
            </div>
          )}

          <div className="qf-layout">
            {/* ───────── Columna principal ───────── */}
            <div>
              {/* 1 · Datos */}
              <section className="qf-card">
                <div className="qf-card__head">
                  <div>
                    <h3 className="qf-card__title"><span className="qf-num">1</span> ¿Para quién y para cuándo?</h3>
                  </div>
                </div>
                <div className="qf-grid" style={{ marginBottom: 12 }}>
                  <div>
                    <label className="qf-lbl">Cliente</label>
                    <select className="qf-in" value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
                      <option value="">Cliente nuevo (escribo el nombre)</option>
                      {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </div>
                  {!customerId && (
                    <div>
                      <label className="qf-lbl">Nombre del cliente o del evento</label>
                      <input className="qf-in" placeholder="Ej: Cumpleaños de Silvana" value={clientName} onChange={(e) => setClientName(e.target.value)} />
                    </div>
                  )}
                </div>
                <div className="qf-grid">
                  <div>
                    <label className="qf-lbl">Fecha del evento</label>
                    <input type="date" className="qf-in" value={eventDate} onChange={(e) => setEventDate(e.target.value)} />
                  </div>
                  <div>
                    <label className="qf-lbl">Cantidad de personas</label>
                    <input type="number" className="qf-in" min={1} step={1} value={people} onChange={(e) => setPeople(e.target.value)} />
                  </div>
                  <div>
                    <label className="qf-lbl">Tipo de evento</label>
                    <input className="qf-in" placeholder="Cumpleaños, empresa…" value={saleType} onChange={(e) => setSaleType(e.target.value)} />
                  </div>
                </div>
              </section>

              {/* 2 · Productos */}
              <section className="qf-card">
                <div className="qf-card__head">
                  <div>
                    <h3 className="qf-card__title"><span className="qf-num">2</span> ¿Qué le vas a servir?</h3>
                    <p className="qf-sub">Elegí los productos. El precio sale de la lista de precios; si querés otro, escribilo en la línea.</p>
                  </div>
                </div>

                <div className="qf-strip">
                  <div>
                    <label className="qf-lbl">Lista de precios</label>
                    <select className="qf-in" value={channel} onChange={(e) => setChannel(e.target.value as PriceType)}>
                      {PRICE_TYPES.map((p) => <option key={p} value={p}>{PRICE_TYPE_LABELS[p]}</option>)}
                    </select>
                  </div>
                  <div style={{ minWidth: 190 }}>
                    <label className="qf-lbl">Recargo sobre la lista (%)</label>
                    <input type="number" className="qf-in" step={1} placeholder="0" value={extraPct} onChange={(e) => setExtraPct(e.target.value)} />
                  </div>
                  <div className="qf-hint" style={{ flex: 1, minWidth: 200 }}>Ejemplo: con 15% un producto de $1.000 en lista se presupuesta a $1.150.</div>
                </div>

                {items.length > 0 && (
                  <div>
                    <div className="qf-line qf-line--head">
                      <span>Producto</span><span>Cantidad</span><span>Precio unit.</span><span style={{ textAlign: "right" }}>Subtotal</span><span />
                    </div>
                    {items.map((it, i) => {
                      const line = lineFor(i);
                      const unit = productsById.get(it.productId)?.unit;
                      const bad = line && line.warning !== "OK";
                      return (
                        <Fragment key={i}>
                          <div className="qf-line">
                            <div className="qf-line__name">
                              {it.productName}
                              {unit ? <span className="qf-hint"> · {String(unit).toLowerCase()}</span> : null}
                              {it.channel !== channel && <span className="qf-hint"> · lista {PRICE_TYPE_LABELS[it.channel]}</span>}
                            </div>
                            <input type="number" className="qf-in" min={0} step={0.5} value={it.quantity} onChange={(e) => patchItem(i, { quantity: e.target.value })} aria-label="Cantidad" />
                            <input
                              type="number" className="qf-in" min={0} aria-label="Precio unitario"
                              placeholder={line?.unitPrice != null ? formatCurrency(line.unitPrice) : "—"}
                              value={it.manualPrice}
                              onChange={(e) => patchItem(i, { manualPrice: e.target.value })}
                              title="Dejalo vacío para usar el precio de la lista"
                            />
                            <div className="qf-line__sub">{line ? formatCurrency(line.subtotal) : "—"}</div>
                            <button className="qf-x" onClick={() => removeItem(i)} aria-label="Quitar producto"><X size={15} /></button>
                            {line && (
                              <div className="qf-line__meta">
                                {bad ? <span className={line.warning === "GANANCIA_BAJA" ? "qf-warn--soft" : "qf-warn"}>{line.warningText}</span>
                                  : line.unitCost ? <>Te cuesta {formatCurrency(line.costTotal)} · ganás {pct(line.marginPct)} sobre el costo</> : null}
                                {bad && line.unitCost ? <> · te cuesta {formatCurrency(line.costTotal)}</> : null}
                                {" "}
                                <button className="qf-chip" style={{ padding: "1px 8px", fontSize: 12 }} onClick={() => setTextIndex(textIndex === i ? null : i)}>
                                  {it.docLabel || it.docDetail || it.docOptions.length ? "✎ Texto del PDF" : "＋ Texto del PDF"}
                                </button>
                              </div>
                            )}
                          </div>
                          {textIndex === i && (
                            <div style={{ background: "var(--ha-bg-raised)", borderRadius: 8, padding: 12, display: "grid", gap: 8, marginBottom: 8 }}>
                              <div className="qf-hint">Así se lee en el PDF del cliente: <b>{it.quantity} {it.docLabel || it.productName}</b> {it.docDetail}</div>
                              <div className="qf-grid qf-grid--2">
                                <input className="qf-in" placeholder='Nombre (ej: "sándwiches")' value={it.docLabel} onChange={(e) => patchItem(i, { docLabel: e.target.value })} />
                                <input className="qf-in" placeholder='Detalle (ej: "(figacitas caseras)")' value={it.docDetail} onChange={(e) => patchItem(i, { docDetail: e.target.value })} />
                              </div>
                              <textarea className="qf-in" style={{ height: "auto", padding: 10 }} rows={2} placeholder="Opciones, una por línea (ej: sabores a elección). Opcional." value={it.docOptions.join("\n")} onChange={(e) => patchItem(i, { docOptions: e.target.value.split("\n") })} />
                            </div>
                          )}
                        </Fragment>
                      );
                    })}
                  </div>
                )}

                <div style={{ display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap", borderTop: items.length ? "1px solid var(--ha-border)" : "none", paddingTop: items.length ? 14 : 0 }}>
                  <div style={{ flex: 1, minWidth: 220 }}>
                    <label className="qf-lbl">Agregar producto</label>
                    <select className="qf-in" value={newProductId} onChange={(e) => setNewProductId(e.target.value)}>
                      <option value="">Elegí un producto…</option>
                      {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                  </div>
                  <div style={{ width: 110 }}>
                    <label className="qf-lbl">Cantidad</label>
                    <input type="number" className="qf-in" min={0.001} step={0.5} value={newQty} onChange={(e) => setNewQty(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") addItem(); }} />
                  </div>
                  <button className="ha-btn ha-btn--primary" style={{ height: 38 }} onClick={addItem}><Plus size={14} /> Agregar</button>
                </div>
              </section>

              {/* 3 · Extras */}
              <section className="qf-card">
                <div className="qf-card__head">
                  <div>
                    <h3 className="qf-card__title"><span className="qf-num">3</span> Extras del evento</h3>
                    <p className="qf-sub">Solo agregá lo que haga falta. Si no ponés “Le cobramos”, se cobra al costo.</p>
                  </div>
                </div>

                {stdVisible.map((def) => {
                  const row = std[def.kind];
                  const calc = agregadoFor(def.kind);
                  const setRow = (patch: Partial<StdRow>) => setStd((prev) => ({ ...prev, [def.kind]: { ...prev[def.kind], ...patch } }));
                  return (
                    <div key={def.kind} className="qf-extra">
                      <div>
                        <div className="qf-line__name">{def.concept}</div>
                        <div className="qf-hint">{def.help}{calc ? ` · total ${formatCurrency(calc.subtotal)}` : ""}</div>
                      </div>
                      <div>
                        <label className="qf-lbl">Cantidad ({def.unit})</label>
                        <input type="number" className="qf-in" min={0} value={row.qty} onChange={(e) => setRow({ qty: e.target.value })} />
                      </div>
                      <div>
                        <label className="qf-lbl">Nos cuesta (c/u)</label>
                        <input type="number" className="qf-in" min={0} placeholder={def.hourly && preview ? formatCurrency(preview.hourlyRate) : "0"} value={row.cost} onChange={(e) => setRow({ cost: e.target.value })} />
                      </div>
                      <div>
                        <label className="qf-lbl">Le cobramos (c/u)</label>
                        {def.charged
                          ? <input type="number" className="qf-in" min={0} placeholder="igual al costo" value={row.price} onChange={(e) => setRow({ price: e.target.value })} />
                          : <div className="qf-hint" style={{ height: 38, display: "flex", alignItems: "center" }}>no se cobra</div>}
                      </div>
                      <button className="qf-x" onClick={() => removeKind(def.kind)} aria-label="Quitar"><X size={15} /></button>
                    </div>
                  );
                })}

                {others.map((o, i) => {
                  const nth = othersWithQty.findIndex((x) => x.i === i);
                  const calc = nth >= 0 ? agregadoFor("OTROS", nth) : undefined;
                  const setO = (patch: Partial<OtherRow>) => setOthers((prev) => prev.map((x, idx) => (idx === i ? { ...x, ...patch } : x)));
                  return (
                    <div key={`o${i}`} className="qf-extra">
                      <div>
                        <label className="qf-lbl">Concepto</label>
                        <input className="qf-in" placeholder="Ej: alquiler de mesas" value={o.concept} onChange={(e) => setO({ concept: e.target.value })} />
                        {calc && <div className="qf-hint" style={{ marginTop: 4 }}>total {formatCurrency(calc.subtotal)}</div>}
                      </div>
                      <div>
                        <label className="qf-lbl">Cantidad</label>
                        <input type="number" className="qf-in" min={0} value={o.qty} onChange={(e) => setO({ qty: e.target.value })} />
                      </div>
                      <div>
                        <label className="qf-lbl">Nos cuesta (c/u)</label>
                        <input type="number" className="qf-in" min={0} value={o.cost} onChange={(e) => setO({ cost: e.target.value })} />
                      </div>
                      <div>
                        <label className="qf-lbl">Le cobramos (c/u)</label>
                        <input type="number" className="qf-in" min={0} placeholder="igual al costo" value={o.price} onChange={(e) => setO({ price: e.target.value })} />
                      </div>
                      <button className="qf-x" onClick={() => setOthers((prev) => prev.filter((_, idx) => idx !== i))} aria-label="Quitar"><X size={15} /></button>
                    </div>
                  );
                })}

                <div className="qf-chips">
                  {stdHidden.map((d) => (
                    <button key={d.kind} className="qf-chip" onClick={() => addKind(d.kind)}>＋ {d.concept.replace(/ \(.*\)$/, "")}</button>
                  ))}
                  <button className="qf-chip" onClick={() => setOthers((prev) => [...prev, { concept: "", qty: "1", unit: "unidad", cost: "", price: "" }])}>＋ Otro</button>
                </div>
              </section>

              {/* 4 · Packaging */}
              <section className="qf-card">
                <div className="qf-card__head">
                  <div>
                    <h3 className="qf-card__title"><span className="qf-num">4</span> Packaging (cajas, etiquetas, potes…)</h3>
                    <p className="qf-sub">Se calcula solo según lo que cargaste. {t ? <>Hoy suma <b>{formatCurrency(t.subtotalPackaging)}</b>.</> : null}</p>
                  </div>
                  <button className="ha-btn ha-btn--secondary" style={{ height: 34 }} onClick={() => setShowPack((v) => !v)}>{showPack ? "Ocultar" : "Ver detalle"}</button>
                </div>
                {missingPackCost && (
                  <div className="qf-warn--soft" style={{ fontSize: 13, marginBottom: 8 }}>
                    ⚠️ Falta cargar el costo de algún insumo, así que el packaging puede estar costando menos de lo real.{" "}
                    <button className="qf-chip" style={{ padding: "2px 10px" }} onClick={onOpenSettings}>Configurar packaging</button>
                  </div>
                )}
                {showPack && preview && preview.packaging.length > 0 && (
                  <table className="qf-table">
                    <thead><tr><th>Qué</th><th>Cantidad</th><th>Otra cantidad</th><th>Costo c/u</th><th style={{ textAlign: "right" }}>Total</th></tr></thead>
                    <tbody>
                      {preview.packaging.map((p, i) => {
                        const meta = preview.packagingMeta[i];
                        const key = meta?.ruleId ?? String(i);
                        return (
                          <tr key={key}>
                            <td>{p.concept}</td>
                            <td>{formatQuantity(p.quantity)}</td>
                            <td style={{ width: 130 }}><input type="number" className="qf-in" min={0} placeholder={meta?.autoQuantity != null ? `auto (${formatQuantity(meta.autoQuantity)})` : "auto"} value={packagingManual[key] ?? ""} onChange={(e) => setPackagingManual((prev) => ({ ...prev, [key]: e.target.value }))} /></td>
                            <td>{formatCurrency(p.unitCost)}</td>
                            <td style={{ textAlign: "right" }}>{formatCurrency(p.subtotal)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
                {!preview && <div className="qf-hint">Aparece cuando cargues productos.</div>}
                {!missingPackCost && (
                  <div style={{ marginTop: 10 }}>
                    <button className="qf-chip" onClick={onOpenSettings}><Settings2 size={12} style={{ verticalAlign: "-2px" }} /> Cambiar las reglas de packaging</button>
                  </div>
                )}
              </section>

              {/* 5 · Precio final */}
              <section className="qf-card">
                <div className="qf-card__head">
                  <div>
                    <h3 className="qf-card__title"><span className="qf-num">5</span> Precio final</h3>
                    <p className="qf-sub">Opcional: aplicá un descuento o acordá un precio redondo con el cliente.</p>
                  </div>
                </div>
                <div className="qf-grid qf-grid--2">
                  <div>
                    <label className="qf-lbl">Descuento (%). En negativo es un recargo.</label>
                    <input type="number" className="qf-in" step={1} min={-100} max={100} placeholder="0" value={discount} onChange={(e) => setDiscount(e.target.value)} />
                  </div>
                  <div>
                    <label className="qf-lbl">Precio acordado con el cliente</label>
                    <input type="number" className="qf-in" min={0} step={1000} placeholder={t ? `Calculado: ${formatCurrency(t.calculatedTotal)}` : "Se calcula solo"} value={finalPrice} onChange={(e) => setFinalPrice(e.target.value)} />
                    <div className="qf-hint" style={{ marginTop: 4 }}>Si lo completás, es el total que se cobra, sin importar el cálculo.</div>
                  </div>
                </div>
              </section>

              <details className="qf-card qf-details">
                <summary>Datos del PDF para el cliente</summary>
                <div style={{ marginTop: 14 }}>
                  <div className="qf-grid" style={{ marginBottom: 12 }}>
                    <div>
                      <label className="qf-lbl">Nombre del menú</label>
                      <input className="qf-in" placeholder="Ej: Menú Mixto" value={menuName} onChange={(e) => setMenuName(e.target.value)} />
                    </div>
                    <div>
                      <label className="qf-lbl">Validez (días)</label>
                      <input type="number" className="qf-in" min={1} step={1} value={validityDays} onChange={(e) => setValidityDays(e.target.value)} />
                    </div>
                    <div>
                      <label className="qf-lbl">Seña (%)</label>
                      <input type="number" className="qf-in" min={0} max={100} step={5} value={depositPct} onChange={(e) => setDepositPct(e.target.value)} />
                    </div>
                  </div>
                  <label className="qf-lbl">Información general (una viñeta por línea)</label>
                  <textarea className="qf-in" style={{ height: "auto", padding: 10 }} rows={5} value={infoLines} onChange={(e) => setInfoLines(e.target.value)} />
                  <div className="qf-hint" style={{ marginTop: 4 }}>Podés usar {"{personas}"}, {"{validez}"} y {"{sena}"}: se reemplazan solos.</div>
                </div>
              </details>
            </div>

            {/* ───────── Resumen ───────── */}
            <aside className="qf-summary">
              <div className="qf-card" style={{ marginBottom: 0 }}>
                <div className="qf-lbl">Total a cobrar</div>
                <div className="qf-total">{t ? formatCurrency(t.total) : "—"}</div>
                <div className="qf-hint" style={{ fontSize: 13, marginTop: 4 }}>
                  {calculating ? "Calculando…" : t?.pricePerPerson != null ? `${formatCurrency(t.pricePerPerson)} por persona` : t ? "Cargá la cantidad de personas para ver el precio por persona" : "Cargá productos para ver el total"}
                </div>

                {t && (
                  <div style={{ marginTop: 14 }}>
                    <div className="qf-kv"><span>Productos</span><span>{formatCurrency(t.subtotalProductos)}</span></div>
                    <div className="qf-kv"><span>Extras</span><span>{formatCurrency(t.subtotalAgregados)}</span></div>
                    <div className="qf-kv"><span>Packaging</span><span>{formatCurrency(t.subtotalPackaging)}</span></div>
                    {t.descuentoAplicado !== 0 && <div className="qf-kv"><span>{t.descuentoAplicado > 0 ? "Descuento" : "Recargo"}</span><span>{t.descuentoAplicado > 0 ? "−" : "+"}{formatCurrency(Math.abs(t.descuentoAplicado))}</span></div>}
                    {t.finalPriceOverride > 0 && <div className="qf-kv"><span>Precio acordado</span><span>{formatCurrency(t.finalPriceOverride)}</span></div>}
                  </div>
                )}

                <div className={`qf-profit ${profitClass}`}>
                  {costKnown && t ? (
                    <>
                      <div className="qf-hint" style={{ marginBottom: 2 }}>{t.status === "PIERDE" ? "Con este precio perdés plata" : t.status === "BAJA" ? "Ganancia baja" : "Tu ganancia"}</div>
                      <div className="qf-profit__big">{formatCurrency(t.ganancia)}</div>
                      <div style={{ fontSize: 13, marginTop: 4 }}>
                        Te cuesta {formatCurrency(t.costoTotal)} hacerlo, o sea ganás {pct(t.gananciaPct)} sobre el costo.
                      </div>
                      {t.comisiones > 0 && <div className="qf-hint" style={{ marginTop: 4 }}>Incluye {formatCurrency(t.comisiones)} de comisión de cobro.</div>}
                    </>
                  ) : t ? (
                    <div style={{ fontSize: 13 }}>
                      No se puede calcular la ganancia: falta el costo de <b>{productsMissingCost.join(", ") || "algún producto"}</b>. Cargalo en Recetas o Costos.
                    </div>
                  ) : (
                    <div className="qf-hint">Acá vas a ver cuánto ganás.</div>
                  )}
                </div>

                {preview?.control && (
                  <details className="qf-details" style={{ marginTop: 14 }}>
                    <summary>¿Alcanza para {people || "los invitados"} personas?</summary>
                    <div style={{ marginTop: 8 }}>
                      <div className="qf-hint" style={{ marginBottom: 6 }}>Tu referencia para {preview.control.tierLabel}.</div>
                      {preview.control.rows.map((r) => (
                        <div key={r.key} className="qf-kv" style={{ fontSize: 13 }}>
                          <span>{r.label}</span>
                          <span className={r.difference < 0 ? "qf-warn--soft" : ""}>{formatQuantity(r.quoted)} de {formatQuantity(r.suggested)} {r.unit}</span>
                        </div>
                      ))}
                    </div>
                  </details>
                )}
              </div>
            </aside>
          </div>
        </div>

        <div className="ha-modal__foot">
          <button className="ha-btn ha-btn--secondary" onClick={onClose}>Cancelar</button>
          <button className="ha-btn ha-btn--primary" onClick={() => void handleSubmit()} disabled={submitting || calculating}>
            {submitting ? "Guardando…" : "Guardar presupuesto"}
          </button>
        </div>
      </div>
    </div>
  );
}
