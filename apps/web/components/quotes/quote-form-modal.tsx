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
  { kind: "SALSAS", concept: "Salsas", unit: "pote", hourly: false, charged: true, help: "Cada unidad es un pote. El pote, la etiqueta y la bolsa se suman solos en el paso 4." },
  { kind: "TABLA_REGALO", concept: "Tabla de regalo (la paga el cliente)", unit: "unidad", hourly: false, charged: true, help: "Se cobra al costo, como un presente de Alumo. Su packaging se suma solo en el paso 4." },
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
  const statusColor = t?.status === "PIERDE" ? "var(--ha-red)" : t?.status === "BAJA" ? "#b7791f" : "inherit";

  return (
    <div className="ha-modal-backdrop" onClick={onClose}>
      <div className="ha-modal" style={{ maxWidth: 980 }} onClick={(e) => e.stopPropagation()}>
        <div className="ha-modal__head">
          <span className="ha-modal__title">{editing ? "Editar presupuesto" : "Nuevo presupuesto"}</span>
          <button className="ha-iconbtn" onClick={onClose} aria-label="Cerrar"><X size={18} /></button>
        </div>

        <div className="ha-modal__body">
          {/* RESUMEN: siempre a la vista */}
          <div style={{ position: "sticky", top: -1, zIndex: 3, background: "var(--ha-surface, #fff)", paddingBottom: 10, marginBottom: 10, borderBottom: "1px solid var(--ha-border, rgba(0,0,0,0.1))" }}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 8 }}>
              <div className="rc-resrow"><span className="rc-resrow__n"><b>Total a cobrar</b></span><span className="rc-resrow__v"><b>{t ? formatCurrency(t.total) : "—"}</b></span></div>
              <div className="rc-resrow"><span className="rc-resrow__n">Por persona</span><span className="rc-resrow__v">{t?.pricePerPerson != null ? formatCurrency(t.pricePerPerson) : "—"}</span></div>
              <div className="rc-resrow"><span className="rc-resrow__n">Costo total</span><span className="rc-resrow__v">{t ? formatCurrency(t.costoTotal) : "—"}</span></div>
              <div className="rc-resrow"><span className="rc-resrow__n">Ganancia</span><span className="rc-resrow__v" style={{ color: statusColor }}>{t ? formatCurrency(t.ganancia) : "—"}</span></div>
              <div className="rc-resrow"><span className="rc-resrow__n">Ganancia s/ costo</span><span className="rc-resrow__v" style={{ color: statusColor }}>{t ? pct(t.gananciaPct) : "—"}</span></div>
            </div>
            <div style={{ fontSize: 12, marginTop: 6, color: statusColor }}>
              {calculating ? "Calculando…" : t?.statusText || "Cargá productos para ver el total y la ganancia."}
            </div>
          </div>

          {drift != null && (
            <div style={{ fontSize: 12, padding: "8px 10px", border: "1px solid #b7791f", borderRadius: 7, marginBottom: 12 }}>
              Con los precios y costos de hoy este presupuesto da {formatCurrency(drift)} y lo guardaste en {formatCurrency(savedTotal)}. Si guardás, se actualiza con los valores de hoy.
            </div>
          )}

          {/* PASO 1 */}
          <div className="rc-card__title" style={sectionTitle}>Paso 1 · Datos del evento</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 12 }}>
            <div className="ha-field">
              <label className="ha-label">Cliente existente</label>
              <select className="ha-input ha-select" value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
                <option value="">Sin cliente (usar nombre libre)</option>
                {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div className="ha-field">
              <label className="ha-label">Nombre del cliente / evento</label>
              <input className="ha-input" placeholder="Ej: Cumpleaños Fede" value={clientName} onChange={(e) => setClientName(e.target.value)} />
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12, marginBottom: 18 }}>
            <div className="ha-field">
              <label className="ha-label">Fecha del evento</label>
              <input type="date" className="ha-input" value={eventDate} onChange={(e) => setEventDate(e.target.value)} />
            </div>
            <div className="ha-field">
              <label className="ha-label">Cantidad de personas</label>
              <input type="number" className="ha-input" min={1} step={1} value={people} onChange={(e) => setPeople(e.target.value)} />
            </div>
            <div className="ha-field">
              <label className="ha-label">Tipo de evento</label>
              <input className="ha-input" placeholder="Cumpleaños, empresa…" value={saleType} onChange={(e) => setSaleType(e.target.value)} />
            </div>
            <div className="ha-field">
              <label className="ha-label">Canal de venta</label>
              <select className="ha-input ha-select" value={channel} onChange={(e) => setChannel(e.target.value as PriceType)}>
                {PRICE_TYPES.map((p) => <option key={p} value={p}>{PRICE_TYPE_LABELS[p]}</option>)}
              </select>
            </div>
            <div className="ha-field">
              <label className="ha-label">% extra sobre el precio del canal</label>
              <input type="number" className="ha-input" step={1} placeholder="0" value={extraPct} onChange={(e) => setExtraPct(e.target.value)} />
            </div>
          </div>

          {/* PASO 2 */}
          <div className="rc-card__title" style={sectionTitle}>Paso 2 · Productos</div>
          <div style={stepHelp}>Elegí el producto y la cantidad. El precio sale solo (precio de carta del canal + % extra). Si necesitás otro, escribilo en “Precio manual”.</div>
          {items.length > 0 && (
            <div className="ps-tablewrap" style={{ marginBottom: 10 }}>
              <table className="rc-table">
                <thead>
                  <tr>
                    <th>Producto</th>
                    <th>Cantidad</th>
                    <th>Canal</th>
                    <th>Precio unit.</th>
                    <th>Precio manual</th>
                    <th>Subtotal</th>
                    <th>Costo total</th>
                    <th>Ganancia</th>
                    <th>Aviso</th>
                    <th style={{ width: 90 }} />
                  </tr>
                </thead>
                <tbody>
                  {items.map((it, i) => {
                    const line = lineFor(i);
                    const unit = productsById.get(it.productId)?.unit;
                    return (
                      <Fragment key={i}>
                        <tr>
                          <td>{it.productName}{unit ? <span style={{ color: "var(--ha-text-3)", fontSize: 11 }}> · {String(unit).toLowerCase()}</span> : null}</td>
                          <td><input type="number" className="rc-finput" style={cell} min={0} step={0.5} value={it.quantity} onChange={(e) => patchItem(i, { quantity: e.target.value })} /></td>
                          <td>
                            <select className="rc-fsel2" style={cell} value={it.channel} onChange={(e) => patchItem(i, { channel: e.target.value as PriceType })} title="Canal distinto al del presupuesto (opcional)">
                              {PRICE_TYPES.map((p) => <option key={p} value={p}>{PRICE_TYPE_LABELS[p]}{p !== channel ? " ★" : ""}</option>)}
                            </select>
                          </td>
                          <td>{line?.unitPrice != null ? formatCurrency(line.unitPrice) : "—"}</td>
                          <td><input type="number" className="rc-finput" style={cell} min={0} placeholder="auto" value={it.manualPrice} onChange={(e) => patchItem(i, { manualPrice: e.target.value })} /></td>
                          <td>{line ? formatCurrency(line.subtotal) : "—"}</td>
                          <td>{line ? formatCurrency(line.costTotal) : "—"}</td>
                          <td>{line ? pct(line.marginPct) : "—"}</td>
                          <td style={{ fontSize: 12 }}>{line?.warningText ?? ""}</td>
                          <td style={{ whiteSpace: "nowrap" }}>
                            <button className="pc-btn pc-btn--ghost pc-btn--sm" onClick={() => setTextIndex(textIndex === i ? null : i)} title="Cómo se lee en el PDF para el cliente">
                              {it.docLabel || it.docDetail || it.docOptions.length ? "✎ Texto" : "＋ Texto"}
                            </button>
                            <button className="rc-xbtn" onClick={() => removeItem(i)} aria-label="Quitar línea"><X size={14} /></button>
                          </td>
                        </tr>
                        {textIndex === i && (
                          <tr>
                            <td colSpan={10} style={{ background: "var(--ha-surface-2, rgba(0,0,0,0.03))" }}>
                              <div style={{ display: "grid", gap: 8, padding: "6px 0" }}>
                                <div style={{ fontSize: 12, color: "var(--ha-text-3)" }}>
                                  Así se lee en el presupuesto del cliente: <b>{it.quantity} {it.docLabel || it.productName}</b> {it.docDetail}
                                </div>
                                <div style={{ display: "grid", gridTemplateColumns: "1fr 2fr", gap: 8 }}>
                                  <input className="ha-input" placeholder='Nombre (ej: "sándwiches")' value={it.docLabel} onChange={(e) => patchItem(i, { docLabel: e.target.value })} />
                                  <input className="ha-input" placeholder='Detalle (ej: "(figacitas caseras de bondiola)")' value={it.docDetail} onChange={(e) => patchItem(i, { docDetail: e.target.value })} />
                                </div>
                                <textarea className="ha-input" rows={3} placeholder="Opciones, una por línea (ej: los sabores a elección). Opcional." value={it.docOptions.join("\n")} onChange={(e) => patchItem(i, { docOptions: e.target.value.split("\n") })} />
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                  <tr>
                    <td><b>Subtotal productos</b></td><td colSpan={4} />
                    <td><b>{t ? formatCurrency(t.subtotalProductos) : "—"}</b></td>
                    <td><b>{t ? formatCurrency(t.costProductos) : "—"}</b></td>
                    <td colSpan={3} />
                  </tr>
                </tbody>
              </table>
            </div>
          )}
          <div className="rc-addrow" style={{ marginBottom: 6 }}>
            <div className="rc-ff" style={{ flex: 2, minWidth: 160 }}>
              <label>Producto</label>
              <select className="rc-fsel2" style={{ width: "100%" }} value={newProductId} onChange={(e) => setNewProductId(e.target.value)}>
                <option value="">Elegí un producto</option>
                {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
            <div className="rc-ff" style={{ width: 110 }}>
              <label>Cantidad</label>
              <input type="number" className="rc-finput" style={{ width: "100%" }} min={0.001} step={0.5} value={newQty} onChange={(e) => setNewQty(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") addItem(); }} />
            </div>
            <button className="pc-btn pc-btn--primary" style={{ height: 40, alignSelf: "flex-end" }} onClick={addItem}><Plus size={14} /> Agregar</button>
          </div>
          <div style={{ fontSize: 11, color: "var(--ha-text-3)", marginBottom: 18 }}>★ = canal distinto al del presupuesto.</div>

          {/* PASO 3 */}
          <div className="rc-card__title" style={sectionTitle}>Paso 3 · Agregados (transporte, salsas, tabla de regalo, personal)</div>
          <div style={stepHelp}>Completá cantidad y costo. Si no ponés “Precio unit.”, se cobra al costo.</div>
          <div className="ps-tablewrap" style={{ marginBottom: 10 }}>
            <table className="rc-table">
              <thead>
                <tr><th>Concepto</th><th>Cantidad</th><th>Unidad</th><th>Costo unit.</th><th>Precio unit. (opcional)</th><th>Subtotal</th><th>Costo total</th></tr>
              </thead>
              <tbody>
                {STANDARD_EXTRAS.map((def) => {
                  const row = std[def.kind];
                  const calc = agregadoFor(def.kind);
                  const setRow = (patch: Partial<StdRow>) => setStd((prev) => ({ ...prev, [def.kind]: { ...prev[def.kind], ...patch } }));
                  return (
                    <tr key={def.kind} title={def.help}>
                      <td>{def.concept}<div style={{ fontSize: 11, color: "var(--ha-text-3)" }}>{def.help}</div></td>
                      <td><input type="number" className="rc-finput" style={cell} min={0} step={1} value={row.qty} onChange={(e) => setRow({ qty: e.target.value })} /></td>
                      <td>{def.unit}</td>
                      <td><input type="number" className="rc-finput" style={cell} min={0} placeholder={def.hourly && preview ? formatCurrency(preview.hourlyRate) : "0"} value={row.cost} onChange={(e) => setRow({ cost: e.target.value })} /></td>
                      <td>{def.charged ? <input type="number" className="rc-finput" style={cell} min={0} placeholder="al costo" value={row.price} onChange={(e) => setRow({ price: e.target.value })} /> : <span style={{ color: "var(--ha-text-3)" }}>no se cobra</span>}</td>
                      <td>{calc ? formatCurrency(calc.subtotal) : "—"}</td>
                      <td>{calc ? formatCurrency(calc.costTotal) : "—"}</td>
                    </tr>
                  );
                })}
                {others.map((o, i) => {
                  const nth = othersWithQty.findIndex((x) => x.i === i);
                  const calc = nth >= 0 ? agregadoFor("OTROS", nth) : undefined;
                  const setO = (patch: Partial<OtherRow>) => setOthers((prev) => prev.map((x, idx) => (idx === i ? { ...x, ...patch } : x)));
                  return (
                    <tr key={`o${i}`}>
                      <td>
                        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                          <input className="rc-finput" style={{ width: "100%" }} placeholder="Concepto (ej: alquiler de mesas)" value={o.concept} onChange={(e) => setO({ concept: e.target.value })} />
                          <button className="rc-xbtn" onClick={() => setOthers((prev) => prev.filter((_, idx) => idx !== i))} aria-label="Quitar"><X size={14} /></button>
                        </div>
                      </td>
                      <td><input type="number" className="rc-finput" style={cell} min={0} value={o.qty} onChange={(e) => setO({ qty: e.target.value })} /></td>
                      <td><input className="rc-finput" style={cell} value={o.unit} onChange={(e) => setO({ unit: e.target.value })} /></td>
                      <td><input type="number" className="rc-finput" style={cell} min={0} value={o.cost} onChange={(e) => setO({ cost: e.target.value })} /></td>
                      <td><input type="number" className="rc-finput" style={cell} min={0} placeholder="al costo" value={o.price} onChange={(e) => setO({ price: e.target.value })} /></td>
                      <td>{calc ? formatCurrency(calc.subtotal) : "—"}</td>
                      <td>{calc ? formatCurrency(calc.costTotal) : "—"}</td>
                    </tr>
                  );
                })}
                <tr>
                  <td><button className="pc-btn pc-btn--ghost pc-btn--sm" onClick={() => setOthers((prev) => [...prev, { concept: "", qty: "1", unit: "unidad", cost: "", price: "" }])}><Plus size={13} /> Otro concepto</button></td>
                  <td colSpan={4}><b>Subtotal agregados</b></td>
                  <td><b>{t ? formatCurrency(t.subtotalAgregados) : "—"}</b></td>
                  <td />
                </tr>
              </tbody>
            </table>
          </div>

          {/* PASO 4 */}
          <div className="rc-card__title" style={{ ...sectionTitle, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span>Paso 4 · Packaging (se calcula solo; revisalo)</span>
            <button className="pc-btn pc-btn--ghost pc-btn--sm" onClick={onOpenSettings}><Settings2 size={13} /> Configurar reglas</button>
          </div>
          <div style={stepHelp}>Sale de lo que cargaste arriba. Si querés otra cantidad, escribila en “Cantidad manual”.</div>
          {preview && preview.packaging.length > 0 ? (
            <div className="ps-tablewrap" style={{ marginBottom: 18 }}>
              <table className="rc-table">
                <thead><tr><th>Concepto</th><th>Cantidad</th><th>Cantidad manual</th><th>Costo unit.</th><th>Subtotal</th><th>Aviso</th></tr></thead>
                <tbody>
                  {preview.packaging.map((p, i) => {
                    const meta = preview.packagingMeta[i];
                    const key = meta?.ruleId ?? String(i);
                    return (
                      <tr key={key}>
                        <td>{p.concept}</td>
                        <td>{formatQuantity(p.quantity)} <span style={{ color: "var(--ha-text-3)", fontSize: 11 }}>{p.unit}</span></td>
                        <td><input type="number" className="rc-finput" style={cell} min={0} placeholder={meta?.autoQuantity != null ? `auto: ${formatQuantity(meta.autoQuantity)}` : "auto"} value={packagingManual[key] ?? ""} onChange={(e) => setPackagingManual((prev) => ({ ...prev, [key]: e.target.value }))} /></td>
                        <td>{formatCurrency(p.unitCost)}</td>
                        <td>{formatCurrency(p.subtotal)}</td>
                        <td style={{ fontSize: 12 }}>{meta?.missingCost ? "⚠️ falta el costo de un insumo" : ""}</td>
                      </tr>
                    );
                  })}
                  <tr><td colSpan={4}><b>Subtotal packaging</b></td><td><b>{t ? formatCurrency(t.subtotalPackaging) : "—"}</b></td><td /></tr>
                </tbody>
              </table>
            </div>
          ) : (
            <div style={{ fontSize: 12, color: "var(--ha-text-3)", marginBottom: 18 }}>
              {items.length === 0 ? "Aparece cuando cargues productos." : "No hay reglas de packaging configuradas."}
            </div>
          )}

          {/* PASO 5 */}
          <div className="rc-card__title" style={sectionTitle}>Paso 5 · Precio final</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 12 }}>
            <div className="ha-field">
              <label className="ha-label">Descuento % (negativo = recargo)</label>
              <input type="number" className="ha-input" step={1} min={-100} max={100} placeholder="0" value={discount} onChange={(e) => setDiscount(e.target.value)} />
            </div>
            <div className="ha-field">
              <label className="ha-label">Precio final acordado (opcional: manda sobre el total calculado)</label>
              <input type="number" className="ha-input" min={0} step={1000} placeholder={t ? `Calculado: ${formatCurrency(t.calculatedTotal)}` : ""} value={finalPrice} onChange={(e) => setFinalPrice(e.target.value)} />
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 8, marginBottom: 18 }}>
            <div className="rc-resrow"><span className="rc-resrow__n">Subtotal productos</span><span className="rc-resrow__v">{t ? formatCurrency(t.subtotalProductos) : "—"}</span></div>
            <div className="rc-resrow"><span className="rc-resrow__n">Subtotal agregados y packaging</span><span className="rc-resrow__v">{t ? formatCurrency(t.subtotalAgregadosYPackaging) : "—"}</span></div>
            <div className="rc-resrow"><span className="rc-resrow__n">Total calculado</span><span className="rc-resrow__v">{t ? formatCurrency(t.totalAntesDescuento) : "—"}</span></div>
            <div className="rc-resrow"><span className="rc-resrow__n">Descuento aplicado</span><span className="rc-resrow__v">{t ? formatCurrency(t.descuentoAplicado) : "—"}</span></div>
            <div className="rc-resrow"><span className="rc-resrow__n">Total con descuento</span><span className="rc-resrow__v">{t ? formatCurrency(t.calculatedTotal) : "—"}</span></div>
            <div className="rc-resrow"><span className="rc-resrow__n"><b>TOTAL DEL PRESUPUESTO</b>{t && t.finalPriceOverride > 0 ? " (acordado)" : ""}</span><span className="rc-resrow__v"><b>{t ? formatCurrency(t.total) : "—"}</b></span></div>
            <div className="rc-resrow"><span className="rc-resrow__n">Precio por persona</span><span className="rc-resrow__v">{t?.pricePerPerson != null ? formatCurrency(t.pricePerPerson) : "—"}</span></div>
          </div>

          <div className="rc-card__title" style={sectionTitle}>¿Cuánto ganamos con este presupuesto?</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 8, marginBottom: 6 }}>
            <div className="rc-resrow"><span className="rc-resrow__n">Costo de los productos</span><span className="rc-resrow__v">{t ? formatCurrency(t.costProductos) : "—"}</span></div>
            <div className="rc-resrow"><span className="rc-resrow__n">Costo de agregados y packaging</span><span className="rc-resrow__v">{t ? formatCurrency(t.costAgregadosYPackaging) : "—"}</span></div>
            <div className="rc-resrow"><span className="rc-resrow__n">Comisiones de cobro</span><span className="rc-resrow__v">{t ? formatCurrency(t.comisiones) : "—"}</span></div>
            <div className="rc-resrow"><span className="rc-resrow__n"><b>COSTO TOTAL DEL EVENTO</b></span><span className="rc-resrow__v"><b>{t ? formatCurrency(t.costoTotal) : "—"}</b></span></div>
            <div className="rc-resrow"><span className="rc-resrow__n"><b>GANANCIA ($)</b></span><span className="rc-resrow__v" style={{ color: statusColor }}><b>{t ? formatCurrency(t.ganancia) : "—"}</b></span></div>
            <div className="rc-resrow"><span className="rc-resrow__n">Ganancia sobre costo</span><span className="rc-resrow__v" style={{ color: statusColor }}>{t ? pct(t.gananciaPct) : "—"}</span></div>
          </div>
          <div style={{ fontSize: 11, color: "var(--ha-text-3)", marginBottom: 18 }}>
            El costo incluye materia prima, horas de producción y la parte de sueldos y costos fijos que le corresponde. Ganancia sobre costo: 35% significa que por cada $100 de costo se cobran $135.
          </div>

          {preview?.control && (
            <>
              <div className="rc-card__title" style={sectionTitle}>Control: sugerido vs cotizado ({preview.control.tierLabel})</div>
              <div className="ps-tablewrap" style={{ marginBottom: 6 }}>
                <table className="rc-table">
                  <thead><tr><th>Ítem</th><th>Sugerido</th><th>Cotizado</th><th>Diferencia</th></tr></thead>
                  <tbody>
                    {preview.control.rows.map((r) => (
                      <tr key={r.key}>
                        <td>{r.label}</td>
                        <td>{formatQuantity(r.suggested)} {r.unit}</td>
                        <td>{formatQuantity(r.quoted)} {r.unit}</td>
                        <td style={{ color: r.difference < 0 ? "var(--ha-red)" : undefined }}>{r.difference > 0 ? "+" : ""}{formatQuantity(r.difference)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div style={{ fontSize: 11, color: "var(--ha-text-3)", marginBottom: 18 }}>
                Ganancia sugerida para este tramo: {pct(preview.control.tier.profitPct)}. Las salsas cotizadas suman las de los productos y las del paso 3.
              </div>
            </>
          )}

          <div className="rc-card__title" style={sectionTitle}>Para el cliente (PDF / imagen)</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12, marginBottom: 12 }}>
            <div className="ha-field">
              <label className="ha-label">Nombre del menú</label>
              <input className="ha-input" placeholder="Ej: Menú Mixto" value={menuName} onChange={(e) => setMenuName(e.target.value)} />
            </div>
            <div className="ha-field">
              <label className="ha-label">Validez (días)</label>
              <input type="number" className="ha-input" min={1} step={1} value={validityDays} onChange={(e) => setValidityDays(e.target.value)} />
            </div>
            <div className="ha-field">
              <label className="ha-label">Seña (%)</label>
              <input type="number" className="ha-input" min={0} max={100} step={5} value={depositPct} onChange={(e) => setDepositPct(e.target.value)} />
            </div>
          </div>
          <div className="ha-field">
            <label className="ha-label">Información general (una viñeta por línea)</label>
            <textarea className="ha-input" rows={5} value={infoLines} onChange={(e) => setInfoLines(e.target.value)} />
            <span style={{ fontSize: 12, color: "var(--ha-text-3)" }}>Podés usar {"{personas}"}, {"{validez}"} y {"{sena}"}: se reemplazan solos con los datos del presupuesto.</span>
          </div>
        </div>

        <div className="ha-modal__foot">
          <button className="ha-btn ha-btn--secondary" onClick={onClose}>Cancelar</button>
          <button className="ha-btn ha-btn--primary" onClick={() => void handleSubmit()} disabled={submitting || calculating}>
            {submitting ? "Guardando…" : "Guardar"}
          </button>
        </div>
      </div>
    </div>
  );
}
