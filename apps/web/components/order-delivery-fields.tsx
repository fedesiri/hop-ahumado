"use client";

import {
  DELIVERY_MODE_LABELS,
  DELIVERY_PAYMENT_LABELS,
  type DeliveryInfo,
} from "@/lib/order-delivery-info";

type Props = {
  value: DeliveryInfo;
  onChange: (next: DeliveryInfo) => void;
};

/** Bloque "Datos de entrega (opcionales)" del modal de crear/editar orden. */
export function OrderDeliveryFields({ value, onChange }: Props) {
  const set = <K extends keyof DeliveryInfo>(key: K, v: DeliveryInfo[K]) => onChange({ ...value, [key]: v });
  const retira = value.mode === "retira";

  return (
    <div style={{ marginBottom: 12, padding: "12px 14px", borderRadius: 8, background: "rgba(255,255,255,0.03)", border: "1px solid var(--ha-border, rgba(255,255,255,0.12))" }}>
      <div style={{ fontWeight: 500, fontSize: 13, marginBottom: 10, color: "var(--ha-text-2)" }}>Datos de entrega (opcionales)</div>
      <div className="ha-field" style={{ marginBottom: 10 }}>
        <label className="ha-label">Modalidad</label>
        <select className="ha-input" value={value.mode} onChange={(e) => set("mode", e.target.value as DeliveryInfo["mode"])}>
          <option value="">Sin especificar</option>
          {(Object.keys(DELIVERY_MODE_LABELS) as (keyof typeof DELIVERY_MODE_LABELS)[]).map((k) => (
            <option key={k} value={k}>{DELIVERY_MODE_LABELS[k]}</option>
          ))}
        </select>
      </div>
      <div className="ha-field" style={{ marginBottom: 10 }}>
        <label className="ha-label">{retira ? "Hora de retiro" : "Hora de entrega"}</label>
        <input type="time" className="ha-input" value={value.time} onChange={(e) => set("time", e.target.value)} />
      </div>
      {!retira && (
        <>
          <div className="ha-field" style={{ marginBottom: 10 }}>
            <label className="ha-label">Dirección</label>
            <input type="text" className="ha-input" value={value.address} maxLength={200} onChange={(e) => set("address", e.target.value)} placeholder="Calle, número, localidad" />
          </div>
          <div className="ha-field" style={{ marginBottom: 10 }}>
            <label className="ha-label">Referencia (piso, timbre, entre calles)</label>
            <input type="text" className="ha-input" value={value.reference} maxLength={200} onChange={(e) => set("reference", e.target.value)} />
          </div>
        </>
      )}
      <div className="ha-field" style={{ marginBottom: 10 }}>
        <label className="ha-label">{retira ? "Quién retira" : "Quién recibe"}</label>
        <input type="text" className="ha-input" value={value.receiver} maxLength={100} onChange={(e) => set("receiver", e.target.value)} />
      </div>
      <div className="ha-field" style={{ marginBottom: 10 }}>
        <label className="ha-label">Teléfono de contacto</label>
        <input type="tel" className="ha-input" value={value.phone} maxLength={40} onChange={(e) => set("phone", e.target.value)} />
      </div>
      <div className="ha-field">
        <label className="ha-label">Cobro</label>
        <select className="ha-input" value={value.payment} onChange={(e) => set("payment", e.target.value as DeliveryInfo["payment"])}>
          <option value="">Sin especificar</option>
          {(Object.keys(DELIVERY_PAYMENT_LABELS) as (keyof typeof DELIVERY_PAYMENT_LABELS)[]).map((k) => (
            <option key={k} value={k}>{DELIVERY_PAYMENT_LABELS[k]}</option>
          ))}
        </select>
      </div>
    </div>
  );
}
