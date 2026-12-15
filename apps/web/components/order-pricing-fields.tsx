"use client";

import { formatCurrency } from "@/lib/format-currency";
import { resolveFinalTotal, type ExtraInput } from "@/lib/order-agreed-price";

type Props = {
  listTotal: number;
  extras: ExtraInput[];
  onExtrasChange: (next: ExtraInput[]) => void;
  agreedTotal: string;
  onAgreedTotalChange: (next: string) => void;
};

/** Agregados (transporte, packaging…) y precio final acordado del modal de crear/editar orden. */
export function OrderPricingFields({ listTotal, extras, onExtrasChange, agreedTotal, onAgreedTotalChange }: Props) {
  const finalTotal = resolveFinalTotal(listTotal, extras, agreedTotal);
  const setExtra = (i: number, patch: Partial<ExtraInput>) =>
    onExtrasChange(extras.map((e, idx) => (idx === i ? { ...e, ...patch } : e)));

  return (
    <div style={{ marginBottom: 12, padding: "12px 14px", borderRadius: 8, background: "rgba(255,255,255,0.03)", border: "1px solid var(--ha-border, rgba(255,255,255,0.12))" }}>
      <div style={{ fontWeight: 500, fontSize: 13, marginBottom: 4, color: "var(--ha-text-2)" }}>Agregados y precio acordado (opcionales)</div>
      <p style={{ margin: "0 0 10px", color: "var(--ha-text-3)", fontSize: 12 }}>
        Si cobrás algo más que la lista (transporte, packaging, salsas) o acordaste un total, cargalo acá y la orden queda por el total que cobrás.
      </p>
      {extras.map((e, i) => (
        <div key={i} style={{ display: "flex", gap: 8, marginBottom: 8 }}>
          <input type="text" className="ha-input" style={{ flex: 2 }} value={e.concept} maxLength={60} placeholder="Concepto (ej. Transporte)" onChange={(ev) => setExtra(i, { concept: ev.target.value })} />
          <input type="number" className="ha-input" style={{ flex: 1 }} value={e.amount} min={0} placeholder="$" onChange={(ev) => setExtra(i, { amount: ev.target.value })} />
          <button type="button" className="ha-iconbtn" aria-label="Quitar" onClick={() => onExtrasChange(extras.filter((_, idx) => idx !== i))}>✕</button>
        </div>
      ))}
      <button type="button" className="ha-btn ha-btn--secondary" style={{ marginBottom: 10 }} onClick={() => onExtrasChange([...extras, { concept: "", amount: "" }])}>
        + Agregar concepto
      </button>
      <div className="ha-field" style={{ marginBottom: 8 }}>
        <label className="ha-label">Precio final acordado ($) — si lo dejás vacío es lista + agregados</label>
        <input type="number" className="ha-input" value={agreedTotal} min={0} placeholder={String(Math.round(listTotal + extras.reduce((a, e) => a + (Number(e.amount) || 0), 0)))} onChange={(ev) => onAgreedTotalChange(ev.target.value)} />
      </div>
      <div style={{ fontSize: 13, color: "var(--ha-text-2)" }}>
        Lista: {formatCurrency(listTotal)}
        {finalTotal !== null && (
          <> · <strong>Total a cobrar: {formatCurrency(finalTotal)}</strong></>
        )}
      </div>
    </div>
  );
}
