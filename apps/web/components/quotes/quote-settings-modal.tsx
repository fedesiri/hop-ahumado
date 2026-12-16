"use client";

import { apiClient } from "@/lib/api-client";
import { toast } from "@/lib/toast";
import type {
  Product,
  QuotePackagingDriver,
  QuotePackagingRule,
  QuoteProductMetric,
  QuoteReferenceTier,
} from "@/lib/types";
import { Plus, X } from "lucide-react";
import { useEffect, useState } from "react";

const DRIVER_LABELS: Record<QuotePackagingDriver, string> = {
  SANDWICHES: "sándwiches",
  EMPANADAS: "empanadas",
  SAUCE_POTS: "potes de salsa",
  GIFT_BOARDS: "tablas de regalo",
};

const num = (s: string) => {
  const v = Number(String(s).replace(",", "."));
  return Number.isFinite(v) ? v : 0;
};

type Tab = "packaging" | "products" | "tiers";

/**
 * Configuración del cotizador: qué packaging se suma solo, qué lleva cada producto y cuánta comida se
 * sugiere según la cantidad de invitados (lo que el Excel tenía al pie de la hoja "Presupuestos").
 */
export function QuoteSettingsModal({ lineId, onClose, onSaved }: { lineId: string; onClose: () => void; onSaved: () => void }) {
  const [tab, setTab] = useState<Tab>("packaging");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);
  const [metrics, setMetrics] = useState<QuoteProductMetric[]>([]);
  const [rules, setRules] = useState<QuotePackagingRule[]>([]);
  const [tiers, setTiers] = useState<QuoteReferenceTier[]>([]);
  const [configured, setConfigured] = useState(true);
  const [newMetricProduct, setNewMetricProduct] = useState("");

  useEffect(() => {
    (async () => {
      try {
        const [settings, prods] = await Promise.all([
          apiClient.getQuoteSettings(lineId),
          apiClient.getProducts(1, 100, false, undefined, undefined, lineId),
        ]);
        setMetrics(settings.productMetrics);
        setRules(settings.packagingRules);
        setTiers(settings.tiers);
        setConfigured(settings.configured);
        setProducts(prods.data);
      } catch {
        toast.error("No se pudo cargar la configuración");
      } finally {
        setLoading(false);
      }
    })();
  }, [lineId]);

  const nameOf = (id: string) => products.find((p) => p.id === id)?.name ?? "Producto";
  const patchMetric = (i: number, patch: Partial<QuoteProductMetric>) => setMetrics((prev) => prev.map((m, idx) => (idx === i ? { ...m, ...patch } : m)));
  const patchRule = (i: number, patch: Partial<QuotePackagingRule>) => setRules((prev) => prev.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
  const patchTier = (i: number, patch: Partial<QuoteReferenceTier>) => setTiers((prev) => prev.map((t, idx) => (idx === i ? { ...t, ...patch } : t)));

  const rulesWithoutInput = rules.filter((r) => !r.components.some((c) => c.productId || (c.fixedCost ?? 0) > 0)).length;

  const save = async () => {
    setSaving(true);
    try {
      await apiClient.saveQuoteSettings({
        businessLineId: lineId,
        productMetrics: metrics,
        packagingRules: rules.map((r) => ({
          ...r,
          components: r.components.map((c) => ({ productId: c.productId || null, label: c.label || null, fixedCost: c.fixedCost ?? null })),
        })),
        tiers,
      });
      toast.success("Configuración guardada");
      onSaved();
    } catch (e) {
      toast.error(e instanceof Error && e.message ? e.message : "Error al guardar la configuración");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="ha-modal-backdrop" onClick={onClose}>
      <div className="ha-modal" style={{ maxWidth: 860 }} onClick={(e) => e.stopPropagation()}>
        <div className="ha-modal__head">
          <span className="ha-modal__title">Configurar packaging de los presupuestos</span>
          <button className="ha-iconbtn" onClick={onClose} aria-label="Cerrar"><X size={18} /></button>
        </div>
        <div className="ha-modal__body">
          {loading ? (
            <div>Cargando…</div>
          ) : (
            <>
              <div className="qf-tabs" role="tablist">
                <button role="tab" className={`qf-tab ${tab === "packaging" ? "qf-tab--on" : ""}`} onClick={() => setTab("packaging")}>
                  Packaging{rulesWithoutInput > 0 ? ` (${rulesWithoutInput} sin costo)` : ""}
                </button>
                <button role="tab" className={`qf-tab ${tab === "products" ? "qf-tab--on" : ""}`} onClick={() => setTab("products")}>Qué lleva cada producto</button>
                <button role="tab" className={`qf-tab ${tab === "tiers" ? "qf-tab--on" : ""}`} onClick={() => setTab("tiers")}>Cantidades sugeridas</button>
              </div>

              {tab === "packaging" && (
                <>
                  {!configured && (
                    <div className="qf-card" style={{ background: "var(--ha-amber-soft)", borderColor: "var(--ha-amber)", fontSize: 13 }}>
                      Todavía no guardaste nada acá. Te dejé las reglas del Excel: <b>elegí el insumo de cada una</b> (de ahí sale el costo) y tocá Guardar.
                    </div>
                  )}
                  <p className="qf-sub" style={{ marginBottom: 14 }}>
                    Esto es lo que se suma solo a cada presupuesto (cajas, etiquetas, potes…). Para cada cosa indicá <b>cuánto se usa</b> y <b>de qué insumo sale el costo</b>.
                  </p>
                  {rules.map((rule, ri) => (
                    <div key={rule.id} className="qf-rule">
                      <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
                        <input className="qf-in" style={{ fontWeight: 600 }} value={rule.name} onChange={(e) => patchRule(ri, { name: e.target.value })} aria-label="Nombre" />
                        <button className="qf-x" onClick={() => setRules((prev) => prev.filter((_, idx) => idx !== ri))} aria-label="Quitar"><X size={15} /></button>
                      </div>

                      <label className="qf-lbl">Cuánto se usa</label>
                      {rule.drivers.map((d, di) => (
                        <div key={di} style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 6, flexWrap: "wrap" }}>
                          <span style={{ fontSize: 14 }}>{d.perUnits <= 1 ? "1 por cada" : "1 cada"}</span>
                          <input type="number" className="qf-in" style={{ width: 70 }} min={1} value={d.perUnits} onChange={(e) => patchRule(ri, { drivers: rule.drivers.map((x, xi) => (xi === di ? { ...x, perUnits: Math.max(1, num(e.target.value)) } : x)) })} aria-label="Cada cuántas unidades" />
                          <select className="qf-in" style={{ width: 190 }} value={d.driver} onChange={(e) => patchRule(ri, { drivers: rule.drivers.map((x, xi) => (xi === di ? { ...x, driver: e.target.value as QuotePackagingDriver } : x)) })}>
                            {(Object.keys(DRIVER_LABELS) as QuotePackagingDriver[]).map((k) => <option key={k} value={k}>{DRIVER_LABELS[k]}</option>)}
                          </select>
                          {rule.drivers.length > 1 && <button className="qf-x" onClick={() => patchRule(ri, { drivers: rule.drivers.filter((_, xi) => xi !== di) })} aria-label="Quitar"><X size={14} /></button>}
                        </div>
                      ))}
                      <button className="qf-chip" style={{ marginBottom: 14 }} onClick={() => patchRule(ri, { drivers: [...rule.drivers, { driver: "SANDWICHES", perUnits: 1 }] })}>＋ Sumar otra cuenta</button>

                      <label className="qf-lbl" style={{ marginTop: 4 }}>Insumo del que sale el costo</label>
                      {rule.components.map((c, ci) => {
                        const patchComp = (patch: Partial<QuotePackagingRule["components"][number]>) =>
                          patchRule(ri, { components: rule.components.map((x, xi) => (xi === ci ? { ...x, ...patch } : x)) });
                        const missing = !c.productId && !(c.fixedCost && c.fixedCost > 0);
                        return (
                          <div key={ci} style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 6, flexWrap: "wrap" }}>
                            <select className="qf-in" style={{ flex: 1, minWidth: 220, borderColor: missing ? "var(--ha-amber)" : undefined }} value={c.productId ?? ""} onChange={(e) => patchComp({ productId: e.target.value || null })}>
                              <option value="">{c.label ? `Elegí el insumo (en el Excel: ${c.label})` : "Elegí el insumo…"}</option>
                              {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                            </select>
                            <input type="number" className="qf-in" style={{ width: 170 }} min={0} placeholder="o costo fijo $" title="Se usa si el insumo no tiene costo cargado" value={c.fixedCost ?? ""} onChange={(e) => patchComp({ fixedCost: e.target.value === "" ? null : num(e.target.value) })} />
                            {rule.components.length > 1 && <button className="qf-x" onClick={() => patchRule(ri, { components: rule.components.filter((_, xi) => xi !== ci) })} aria-label="Quitar"><X size={14} /></button>}
                          </div>
                        );
                      })}
                      <button className="qf-chip" onClick={() => patchRule(ri, { components: [...rule.components, { productId: null, label: null, fixedCost: null }] })}>＋ Sumar otro insumo</button>
                    </div>
                  ))}
                  <button
                    className="ha-btn ha-btn--secondary"
                    onClick={() => setRules((prev) => [...prev, { id: `regla-${Date.now().toString(36)}`, name: "Nuevo packaging", unit: "unidad", drivers: [{ driver: "SANDWICHES", perUnits: 1 }], components: [{ productId: null, label: null, fixedCost: null }] }])}
                  >
                    <Plus size={14} /> Agregar packaging
                  </button>
                </>
              )}

              {tab === "products" && (
                <>
                  <p className="qf-sub" style={{ marginBottom: 14 }}>
                    Sirve para dos cosas: <b>contar sándwiches y empanadas</b> para el packaging, y avisarte si la <b>carne, las figazzas y las salsas</b> alcanzan para los invitados. Agregá solo los productos que cuenten para eso.
                  </p>
                  {metrics.length > 0 && (
                    <table className="qf-table" style={{ marginBottom: 12 }}>
                      <thead>
                        <tr><th>Producto</th><th>kg de carne</th><th>Figazzas</th><th>Potes de salsa</th><th>¿Es sándwich?</th><th>¿Es empanada?</th><th /></tr>
                      </thead>
                      <tbody>
                        {metrics.map((m, i) => (
                          <tr key={m.productId}>
                            <td style={{ fontWeight: 500 }}>{nameOf(m.productId)}</td>
                            <td style={{ width: 90 }}><input type="number" className="qf-in" min={0} step={0.1} value={m.meatKg} onChange={(e) => patchMetric(i, { meatKg: num(e.target.value) })} /></td>
                            <td style={{ width: 90 }}><input type="number" className="qf-in" min={0} value={m.figazzas} onChange={(e) => patchMetric(i, { figazzas: num(e.target.value) })} /></td>
                            <td style={{ width: 90 }}><input type="number" className="qf-in" min={0} value={m.sauces} onChange={(e) => patchMetric(i, { sauces: num(e.target.value) })} /></td>
                            <td style={{ textAlign: "center" }}><input type="checkbox" checked={m.isSandwich} onChange={(e) => patchMetric(i, { isSandwich: e.target.checked })} /></td>
                            <td style={{ textAlign: "center" }}><input type="checkbox" checked={m.isEmpanada} onChange={(e) => patchMetric(i, { isEmpanada: e.target.checked })} /></td>
                            <td><button className="qf-x" onClick={() => setMetrics((prev) => prev.filter((_, idx) => idx !== i))} aria-label="Quitar"><X size={14} /></button></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                  <div className="qf-hint" style={{ marginBottom: 12 }}>Los números son por cada unidad que se vende de ese producto (por ejemplo, 1 kg de bondiola lleva 1 kg de carne).</div>
                  <div style={{ display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap" }}>
                    <div style={{ flex: 1, minWidth: 220 }}>
                      <label className="qf-lbl">Agregar producto</label>
                      <select className="qf-in" value={newMetricProduct} onChange={(e) => setNewMetricProduct(e.target.value)}>
                        <option value="">Elegí un producto…</option>
                        {products.filter((p) => !metrics.some((m) => m.productId === p.id)).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                      </select>
                    </div>
                    <button
                      className="ha-btn ha-btn--primary" style={{ height: 38 }} disabled={!newMetricProduct}
                      onClick={() => { setMetrics((prev) => [...prev, { productId: newMetricProduct, meatKg: 0, figazzas: 0, sauces: 0, isSandwich: false, isEmpanada: false }]); setNewMetricProduct(""); }}
                    >
                      <Plus size={14} /> Agregar
                    </button>
                  </div>
                </>
              )}

              {tab === "tiers" && (
                <>
                  <p className="qf-sub" style={{ marginBottom: 14 }}>
                    Cuánta comida se recomienda según los invitados. En el presupuesto te muestra si lo que cotizaste alcanza. Se usa la primera fila que cubra la cantidad de invitados.
                  </p>
                  <table className="qf-table" style={{ marginBottom: 12 }}>
                    <thead><tr><th>Hasta (personas)</th><th>Carne (kg)</th><th>Empanadas</th><th>Figazzas</th><th>Salsas</th><th>% ganancia</th><th /></tr></thead>
                    <tbody>
                      {tiers.map((t, i) => (
                        <tr key={i}>
                          <td><input type="number" className="qf-in" min={1} value={t.upToPeople} onChange={(e) => patchTier(i, { upToPeople: num(e.target.value) })} /></td>
                          <td><input type="number" className="qf-in" min={0} step={0.5} value={t.meatKg} onChange={(e) => patchTier(i, { meatKg: num(e.target.value) })} /></td>
                          <td><input type="number" className="qf-in" min={0} value={t.empanadas} onChange={(e) => patchTier(i, { empanadas: num(e.target.value) })} /></td>
                          <td><input type="number" className="qf-in" min={0} value={t.figazzas} onChange={(e) => patchTier(i, { figazzas: num(e.target.value) })} /></td>
                          <td><input type="number" className="qf-in" min={0} value={t.sauces} onChange={(e) => patchTier(i, { sauces: num(e.target.value) })} /></td>
                          <td><input type="number" className="qf-in" min={0} value={Math.round(t.profitPct * 100)} onChange={(e) => patchTier(i, { profitPct: num(e.target.value) / 100 })} /></td>
                          <td><button className="qf-x" onClick={() => setTiers((prev) => prev.filter((_, idx) => idx !== i))} aria-label="Quitar"><X size={14} /></button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <button className="ha-btn ha-btn--secondary" onClick={() => setTiers((prev) => [...prev, { upToPeople: (prev[prev.length - 1]?.upToPeople ?? 0) + 10, meatKg: 0, empanadas: 0, figazzas: 0, sauces: 0, profitPct: 0.3 }])}>
                    <Plus size={14} /> Agregar fila
                  </button>
                </>
              )}
            </>
          )}
        </div>
        <div className="ha-modal__foot">
          <button className="ha-btn ha-btn--secondary" onClick={onClose}>Cancelar</button>
          <button className="ha-btn ha-btn--primary" onClick={() => void save()} disabled={saving || loading}>{saving ? "Guardando…" : "Guardar"}</button>
        </div>
      </div>
    </div>
  );
}
