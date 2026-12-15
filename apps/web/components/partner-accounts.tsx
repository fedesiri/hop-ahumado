"use client";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { apiClient } from "@/lib/api-client";
import { formatCurrency } from "@/lib/format-currency";
import { toast } from "@/lib/toast";
import type { PartnerDebt, PartnerDebtItem } from "@/lib/types";
import Link from "next/link";
import { useState } from "react";

const formatDay = (iso: string) => iso.split("-").reverse().join("/");
const shortName = (partner: string) => partner.match(/\((.+)\)/)?.[1] ?? partner;

type Action = { item: PartnerDebtItem; partner: string; to: "Sí" | "Pendiente" };

function balanceText(owed: number, name: string, biz: string) {
  if (Math.abs(owed) < 0.005) return { text: "Están a mano", color: "var(--ha-green)" };
  if (owed > 0) return { text: `${biz} le debe ${formatCurrency(owed)} a ${name}`, color: "var(--ha-red)" };
  return { text: `${name} le debe ${formatCurrency(-owed)} a ${biz}`, color: "var(--ha-amber, #d97706)" };
}

/** Saldo de cada socio con Alumo, en palabras, con los movimientos que lo componen y cómo corregirlos. */
export function PartnerAccounts({ partners, businessName, onChanged }: { partners: PartnerDebt[]; businessName: string; onChanged: () => void }) {
  const biz = businessName;
  const [action, setAction] = useState<Action | null>(null);
  const [saving, setSaving] = useState(false);

  const visible = partners.filter(
    (p) => p.partner !== "Otro" || p.openItems.length > 0 || p.unratedItems.length > 0 || p.unpaidOrders.length > 0,
  );

  const confirm = async () => {
    if (!action) return;
    setSaving(true);
    try {
      await apiClient.updateCashMovement(action.item.id, { reimbursementStatus: action.to });
      toast.success("Listo, el saldo se actualizó");
      setAction(null);
      onChanged();
    } catch {
      toast.error("No se pudo actualizar el movimiento");
    } finally {
      setSaving(false);
    }
  };

  const Row = ({ item, partner, buttons }: { item: PartnerDebtItem; partner: string; buttons: { label: string; to: "Sí" | "Pendiente"; primary?: boolean }[] }) => (
    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, padding: "10px 0", borderTop: "1px solid var(--ha-border, rgba(128,128,128,0.2))" }}>
      <div style={{ flex: "1 1 220px", minWidth: 0 }}>
        <div style={{ fontWeight: 500, overflowWrap: "anywhere" }}>{item.description}</div>
        <div style={{ fontSize: 12, color: "var(--ha-text-3)", overflowWrap: "anywhere" }}>
          {formatDay(item.date)}
          {item.counterparty ? ` · ${item.counterparty}` : ""}
          {item.paymentMethod ? ` · ${item.paymentMethod}` : ""}
        </div>
        {item.notes && <div style={{ fontSize: 12, color: "var(--ha-text-3)", fontStyle: "italic", overflowWrap: "anywhere" }}>{item.notes}</div>}
      </div>
      <div style={{ fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>{formatCurrency(item.amount)}</div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {buttons.map((b) => (
          <button
            key={b.to}
            className={`ha-btn ${b.primary ? "ha-btn--primary" : "ha-btn--secondary"}`}
            style={{ padding: "6px 10px", fontSize: 13 }}
            onClick={() => setAction({ item, partner, to: b.to })}
          >
            {b.label}
          </button>
        ))}
      </div>
    </div>
  );

  const Section = ({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) => (
    <div style={{ marginTop: 14 }}>
      <div style={{ fontWeight: 600, fontSize: 13 }}>{title}</div>
      {hint && <div style={{ fontSize: 12, color: "var(--ha-text-3)", marginBottom: 2 }}>{hint}</div>}
      {children}
    </div>
  );

  return (
    <div>
      <div className="pc-card" style={{ padding: 16, marginBottom: 16 }}>
        <h2 style={{ margin: "0 0 6px", fontSize: 15 }}>Cuentas con los socios</h2>
        <p style={{ margin: 0, fontSize: 13, color: "var(--ha-text-3)" }}>
          {biz} le debe a un socio lo que pagó de su bolsillo y todavía no se le devolvió. Si además cobró ventas de {biz} sin entregar la plata, o le compró productos a {biz} y no los pagó (incluidas las órdenes sin pagar), eso se resta.
          Cada tarjeta muestra los movimientos que forman el número. Cuando algo ya se arregló, tocá el botón de esa fila.
        </p>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 380px), 1fr))", gap: 16 }}>
        {visible.map((p) => {
          const name = shortName(p.partner);
          const b = balanceText(p.owed, name, biz);
          const expenses = p.openItems.filter((i) => i.type === "EXPENSE");
          const incomes = p.openItems.filter((i) => i.type === "INCOME");
          return (
            <div key={p.partner} className="pc-card" style={{ padding: 16, minWidth: 0 }}>
              <div style={{ fontSize: 13, color: "var(--ha-text-3)" }}>{p.partner}</div>
              <div style={{ fontSize: 18, fontWeight: 700, color: b.color, margin: "2px 0 6px" }}>{b.text}</div>
              <div style={{ fontSize: 13, color: "var(--ha-text-3)" }}>
                Gastos que pagó: {formatCurrency(p.paidExpenses)} − ventas y compras a descontar: {formatCurrency(p.collectedIncome)} − órdenes sin pagar: {formatCurrency(p.unpaidOrdersTotal)} = {formatCurrency(p.owed)}
              </div>

              {expenses.length > 0 && (
                <Section title="Gastos que pagó y no se le devolvieron" hint={`Suman a lo que ${biz} le debe.`}>
                  {expenses.map((i) => (
                    <Row key={i.id} item={i} partner={p.partner} buttons={[{ label: "Ya se le devolvió", to: "Sí", primary: true }]} />
                  ))}
                </Section>
              )}
              {incomes.length > 0 && (
                <Section title="Ventas y compras que se descuentan" hint={`Ventas que cobró él y no llegaron a la caja, o compras que le hizo a ${biz}. Se restan de lo que ${biz} le debe.`}>
                  {incomes.map((i) => (
                    <Row key={i.id} item={i} partner={p.partner} buttons={[{ label: "Ya está saldado", to: "Sí", primary: true }]} />
                  ))}
                </Section>
              )}
              {p.unpaidOrders.length > 0 && (
                <Section
                  title={`Órdenes sin pagar (${p.unpaidOrders.length})`}
                  hint={`Órdenes que ${name} hizo como cliente y todavía no pagó. Se restan de lo que ${biz} le debe. Al registrar el pago desde Órdenes, salen de acá.`}
                >
                  {p.unpaidOrders.map((o) => (
                    <div key={o.id} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, padding: "10px 0", borderTop: "1px solid var(--ha-border, rgba(128,128,128,0.2))" }}>
                      <div style={{ flex: "1 1 220px", minWidth: 0 }}>
                        <div style={{ fontWeight: 500 }}>Orden del {formatDay(o.date)}</div>
                        <div style={{ fontSize: 12, color: "var(--ha-text-3)" }}>{o.delivered ? "Entregada" : "Todavía sin entregar"}</div>
                      </div>
                      <div style={{ fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>{formatCurrency(o.remaining)}</div>
                      <Link href="/orders" className="ha-btn ha-btn--secondary" style={{ padding: "6px 10px", fontSize: 13 }}>
                        Ir a Órdenes
                      </Link>
                    </div>
                  ))}
                </Section>
              )}
              {p.unratedItems.length > 0 && (
                <Section
                  title={`Sin estado (${p.unratedItems.length}): no cuentan en el saldo`}
                  hint="Indicá si sigue pendiente o ya está saldado. Hasta entonces el sistema lo ignora."
                >
                  {p.unratedItems.map((i) => (
                    <Row
                      key={i.id}
                      item={i}
                      partner={p.partner}
                      buttons={[
                        { label: "Sigue pendiente", to: "Pendiente" },
                        { label: "Ya está saldado", to: "Sí", primary: true },
                      ]}
                    />
                  ))}
                </Section>
              )}
              {p.openItems.length === 0 && p.unratedItems.length === 0 && p.unpaidOrders.length === 0 && (
                <p style={{ margin: "12px 0 0", fontSize: 13, color: "var(--ha-text-3)" }}>No hay nada pendiente con {name}.</p>
              )}
            </div>
          );
        })}
      </div>

      {action && (
        <ConfirmDialog
          title={action.to === "Sí" ? "¿Marcar como saldado?" : "¿Dejarlo como pendiente?"}
          description={
            <>
              <strong>{action.item.description}</strong> ({formatCurrency(action.item.amount)}) de {shortName(action.partner)}.{" "}
              {action.to === "Pendiente"
                ? "Pasa a contar en el saldo."
                : action.item.type === "EXPENSE"
                  ? `Ya no suma a lo que ${biz} le debe.`
                  : `Ya no se resta de lo que ${biz} le debe.`}
            </>
          }
          confirmLabel={action.to === "Sí" ? "Sí, ya está saldado" : "Dejar pendiente"}
          destructive={false}
          loading={saving}
          onCancel={() => setAction(null)}
          onConfirm={() => void confirm()}
        />
      )}
    </div>
  );
}
