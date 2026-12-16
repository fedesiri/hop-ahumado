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
  SANDWICHES: "Sándwiches",
  EMPANADAS: "Empanadas",
  SAUCE_POTS: "Potes de salsa (paso 3)",
  GIFT_BOARDS: "Tablas de regalo (paso 3)",
};

const num = (s: string) => {
  const v = Number(String(s).replace(",", "."));
  return Number.isFinite(v) ? v : 0;
};

const cell: React.CSSProperties = { width: "100%", minWidth: 60 };
const help: React.CSSProperties = { fontSize: 12, color: "var(--ha-text-3)", marginBottom: 10 };

/**
 * Parámetros que el Excel tenía en la hoja "Presupuestos": qué productos son sándwich/empanada,
 * cuánta carne/figazzas/salsa lleva cada uno, las reglas de packaging y la tabla de sugeridos.
 */
export function QuoteSettingsModal({ lineId, onClose, onSaved }: { lineId: string; onClose: () => void; onSaved: () => void }) {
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
        toast.error("No se pudieron cargar los parámetros");
      } finally {
        setLoading(false);
      }
    })();
  }, [lineId]);

  const nameOf = (id: string) => products.find((p) => p.id === id)?.name ?? "Producto";

  const patchMetric = (i: number, patch: Partial<QuoteProductMetric>) => setMetrics((prev) => prev.map((m, idx) => (idx === i ? { ...m, ...patch } : m)));
  const patchRule = (i: number, patch: Partial<QuotePackagingRule>) => setRules((prev) => prev.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
  const patchTier = (i: number, patch: Partial<QuoteReferenceTier>) => setTiers((prev) => prev.map((t, idx) => (idx === i ? { ...t, ...patch } : t)));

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
      toast.success("Parámetros guardados");
      onSaved();
    } catch (e) {
      toast.error(e instanceof Error && e.message ? e.message : "Error al guardar los parámetros");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="ha-modal-backdrop" onClick={onClose}>
      <div className="ha-modal" style={{ maxWidth: 900 }} onClick={(e) => e.stopPropagation()}>
        <div className="ha-modal__head">
          <span className="ha-modal__title">Packaging y sugeridos de los presupuestos</span>
          <button className="ha-iconbtn" onClick={onClose} aria-label="Cerrar"><X size={18} /></button>
        </div>
        <div className="ha-modal__body">
          {loading ? (
            <div>Cargando…</div>
          ) : (
            <>
              {!configured && (
                <div style={{ fontSize: 12, padding: "8px 10px", border: "1px solid #b7791f", borderRadius: 7, marginBottom: 14 }}>
                  Todavía no guardaste estos parámetros: se muestran los del Excel como punto de partida. Elegí los insumos de cada regla y tocá Guardar.
                </div>
              )}

              <div className="rc-card__title" style={{ marginBottom: 4 }}>1 · Qué lleva cada producto</div>
              <div style={help}>
                Marcá qué productos son sándwiches o empanadas (cuentan para el packaging) y cuánta carne, figazzas y salsa lleva una unidad de cada uno (alimenta el control “sugerido vs cotizado”). Lo que no cargues cuenta como 0.
              </div>
              {metrics.length > 0 && (
                <div className="ps-tablewrap" style={{ marginBottom: 8 }}>
                  <table className="rc-table">
                    <thead><tr><th>Producto</th><th>kg carne / u</th><th>Figazzas / u</th><th>Potes salsa / u</th><th>Es sándwich</th><th>Es empanada</th><th /></tr></thead>
                    <tbody>
                      {metrics.map((m, i) => (
                        <tr key={m.productId}>
                          <td>{nameOf(m.productId)}</td>
                          <td><input type="number" className="rc-finput" style={cell} min={0} step={0.1} value={m.meatKg} onChange={(e) => patchMetric(i, { meatKg: num(e.target.value) })} /></td>
                          <td><input type="number" className="rc-finput" style={cell} min={0} value={m.figazzas} onChange={(e) => patchMetric(i, { figazzas: num(e.target.value) })} /></td>
                          <td><input type="number" className="rc-finput" style={cell} min={0} value={m.sauces} onChange={(e) => patchMetric(i, { sauces: num(e.target.value) })} /></td>
                          <td style={{ textAlign: "center" }}><input type="checkbox" checked={m.isSandwich} onChange={(e) => patchMetric(i, { isSandwich: e.target.checked })} /></td>
                          <td style={{ textAlign: "center" }}><input type="checkbox" checked={m.isEmpanada} onChange={(e) => patchMetric(i, { isEmpanada: e.target.checked })} /></td>
                          <td><button className="rc-xbtn" onClick={() => setMetrics((prev) => prev.filter((_, idx) => idx !== i))} aria-label="Quitar"><X size={14} /></button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="rc-addrow" style={{ marginBottom: 20 }}>
                <div className="rc-ff" style={{ flex: 2, minWidth: 180 }}>
                  <label>Agregar producto</label>
                  <select className="rc-fsel2" style={{ width: "100%" }} value={newMetricProduct} onChange={(e) => setNewMetricProduct(e.target.value)}>
                    <option value="">Elegí un producto</option>
                    {products.filter((p) => !metrics.some((m) => m.productId === p.id)).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </div>
                <button
                  className="pc-btn pc-btn--primary"
                  style={{ height: 40, alignSelf: "flex-end" }}
                  disabled={!newMetricProduct}
                  onClick={() => {
                    setMetrics((prev) => [...prev, { productId: newMetricProduct, meatKg: 0, figazzas: 0, sauces: 0, isSandwich: false, isEmpanada: false }]);
                    setNewMetricProduct("");
                  }}
                >
                  <Plus size={14} /> Agregar
                </button>
              </div>

              <div className="rc-card__title" style={{ marginBottom: 4 }}>2 · Reglas de packaging</div>
              <div style={help}>
                Cada regla suma una cantidad automática al presupuesto. “1 cada N” redondea para arriba (60 sándwiches / 30 = 2 cajas). Con “1 cada 1” suma la cantidad tal cual. El costo sale del último costo cargado de cada insumo.
              </div>
              <div style={{ display: "grid", gap: 10, marginBottom: 20 }}>
                {rules.map((rule, ri) => (
                  <div key={rule.id} style={{ border: "1px solid var(--ha-border, rgba(0,0,0,0.12))", borderRadius: 8, padding: 10 }}>
                    <div style={{ display: "grid", gridTemplateColumns: "3fr 1fr auto", gap: 8, marginBottom: 8 }}>
                      <input className="ha-input" value={rule.name} onChange={(e) => patchRule(ri, { name: e.target.value })} aria-label="Nombre de la regla" />
                      <input className="ha-input" value={rule.unit} onChange={(e) => patchRule(ri, { unit: e.target.value })} aria-label="Unidad" />
                      <button className="rc-xbtn" onClick={() => setRules((prev) => prev.filter((_, idx) => idx !== ri))} aria-label="Quitar regla"><X size={14} /></button>
                    </div>
                    <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Cuánto se usa</div>
                    {rule.drivers.map((d, di) => (
                      <div key={di} style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 6 }}>
                        <span style={{ fontSize: 12 }}>1 cada</span>
                        <input type="number" className="rc-finput" style={{ width: 70 }} min={1} value={d.perUnits} onChange={(e) => patchRule(ri, { drivers: rule.drivers.map((x, xi) => (xi === di ? { ...x, perUnits: Math.max(1, num(e.target.value)) } : x)) })} />
                        <select className="rc-fsel2" value={d.driver} onChange={(e) => patchRule(ri, { drivers: rule.drivers.map((x, xi) => (xi === di ? { ...x, driver: e.target.value as QuotePackagingDriver } : x)) })}>
                          {(Object.keys(DRIVER_LABELS) as QuotePackagingDriver[]).map((k) => <option key={k} value={k}>{DRIVER_LABELS[k]}</option>)}
                        </select>
                        <button className="rc-xbtn" onClick={() => patchRule(ri, { drivers: rule.drivers.filter((_, xi) => xi !== di) })} aria-label="Quitar"><X size={14} /></button>
                      </div>
                    ))}
                    <button className="pc-btn pc-btn--ghost pc-btn--sm" style={{ marginBottom: 10 }} onClick={() => patchRule(ri, { drivers: [...rule.drivers, { driver: "SANDWICHES", perUnits: 1 }] })}><Plus size={12} /> Otra cantidad</button>

                    <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Insumos (su costo se suma por cada unidad)</div>
                    {rule.components.map((c, ci) => {
                      const patchComp = (patch: Partial<QuotePackagingRule["components"][number]>) =>
                        patchRule(ri, { components: rule.components.map((x, xi) => (xi === ci ? { ...x, ...patch } : x)) });
                      return (
                        <div key={ci} style={{ display: "grid", gridTemplateColumns: "2fr 1fr auto", gap: 8, alignItems: "end", marginBottom: 6 }}>
                          <div>
                            {c.label && !c.productId ? <div style={{ fontSize: 11, color: "var(--ha-text-3)" }}>Excel: {c.label}</div> : null}
                            <select className="rc-fsel2" style={{ width: "100%" }} value={c.productId ?? ""} onChange={(e) => patchComp({ productId: e.target.value || null })}>
                              <option value="">Elegí el insumo…</option>
                              {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                            </select>
                          </div>
                          <input type="number" className="rc-finput" style={cell} min={0} placeholder="Costo fijo (si no hay costo cargado)" title="Se usa si el insumo no tiene costo cargado" value={c.fixedCost ?? ""} onChange={(e) => patchComp({ fixedCost: e.target.value === "" ? null : num(e.target.value) })} />
                          <button className="rc-xbtn" onClick={() => patchRule(ri, { components: rule.components.filter((_, xi) => xi !== ci) })} aria-label="Quitar"><X size={14} /></button>
                        </div>
                      );
                    })}
                    <button className="pc-btn pc-btn--ghost pc-btn--sm" onClick={() => patchRule(ri, { components: [...rule.components, { productId: null, label: null, fixedCost: null }] })}><Plus size={12} /> Otro insumo</button>
                  </div>
                ))}
                <div>
                  <button
                    className="pc-btn pc-btn--ghost pc-btn--sm"
                    onClick={() => setRules((prev) => [...prev, { id: `regla-${Date.now().toString(36)}`, name: "Nueva regla", unit: "unidad", drivers: [{ driver: "SANDWICHES", perUnits: 1 }], components: [{ productId: null, label: null, fixedCost: null }] }])}
                  >
                    <Plus size={13} /> Nueva regla de packaging
                  </button>
                </div>
              </div>

              <div className="rc-card__title" style={{ marginBottom: 4 }}>3 · Tabla de referencia (sugerido según personas)</div>
              <div style={help}>Se usa el primer tramo que alcance la cantidad de personas del presupuesto (si se pasa, el último).</div>
              <div className="ps-tablewrap" style={{ marginBottom: 8 }}>
                <table className="rc-table">
                  <thead><tr><th>Personas (hasta)</th><th>Carne (kg)</th><th>Empanadas</th><th>Figazzas</th><th>Salsas</th><th>% ganancia</th><th /></tr></thead>
                  <tbody>
                    {tiers.map((t, i) => (
                      <tr key={i}>
                        <td><input type="number" className="rc-finput" style={cell} min={1} value={t.upToPeople} onChange={(e) => patchTier(i, { upToPeople: num(e.target.value) })} /></td>
                        <td><input type="number" className="rc-finput" style={cell} min={0} step={0.5} value={t.meatKg} onChange={(e) => patchTier(i, { meatKg: num(e.target.value) })} /></td>
                        <td><input type="number" className="rc-finput" style={cell} min={0} value={t.empanadas} onChange={(e) => patchTier(i, { empanadas: num(e.target.value) })} /></td>
                        <td><input type="number" className="rc-finput" style={cell} min={0} value={t.figazzas} onChange={(e) => patchTier(i, { figazzas: num(e.target.value) })} /></td>
                        <td><input type="number" className="rc-finput" style={cell} min={0} value={t.sauces} onChange={(e) => patchTier(i, { sauces: num(e.target.value) })} /></td>
                        <td><input type="number" className="rc-finput" style={cell} min={0} value={Math.round(t.profitPct * 100)} onChange={(e) => patchTier(i, { profitPct: num(e.target.value) / 100 })} /></td>
                        <td><button className="rc-xbtn" onClick={() => setTiers((prev) => prev.filter((_, idx) => idx !== i))} aria-label="Quitar"><X size={14} /></button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <button className="pc-btn pc-btn--ghost pc-btn--sm" onClick={() => setTiers((prev) => [...prev, { upToPeople: (prev[prev.length - 1]?.upToPeople ?? 0) + 10, meatKg: 0, empanadas: 0, figazzas: 0, sauces: 0, profitPct: 0.3 }])}><Plus size={13} /> Agregar tramo</button>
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
