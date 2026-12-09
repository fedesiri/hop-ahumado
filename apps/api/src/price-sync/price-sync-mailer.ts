import nodemailer from "nodemailer";
import type { PriceSyncReport } from "./price-sync.service";

const ars = (n: number | null) => (n == null ? "—" : `$${n.toLocaleString("es-AR")}`);
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function buildPriceSyncSubject(r: PriceSyncReport): string {
  if (r.aborted) return "⚠️ Sync de precios Bierlife: revisar (no se aplicó nada)";
  const prefix = r.dryRun ? "[SIMULACRO] " : "";
  return `${prefix}Sync de precios Bierlife: ${r.changes.length} cambio(s)`;
}

function list(title: string, items: string[]): string {
  if (items.length === 0) return "";
  return `<h3>${esc(title)}</h3><ul>${items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>`;
}

export function buildPriceSyncHtml(r: PriceSyncReport): string {
  const rows = r.changes
    .map(
      (c) =>
        `<tr><td>${esc(c.productName)}</td><td align="right">${ars(c.oldPrice)}</td><td align="right">${ars(c.oldCost)}</td><td align="right"><b>${ars(c.newPrice)}</b></td></tr>`,
    )
    .join("");
  return `
<div style="font-family:Arial,sans-serif;font-size:14px">
  <p>${r.dryRun ? "<b>Simulacro: no se modificó nada.</b> " : ""}Comparación contra la web de Bierlife (${r.catalogRows} filas activas, ${r.matched} emparejadas).</p>
  ${r.aborted ? `<p style="color:#b00"><b>${esc(r.aborted)}</b></p>` : ""}
  ${
    r.changes.length
      ? `<table cellpadding="6" cellspacing="0" border="1" style="border-collapse:collapse"><tr><th>Producto</th><th>Fábrica anterior</th><th>Costo anterior</th><th>Precio nuevo (fábrica = costo)</th></tr>${rows}</table>`
      : "<p>Sin diferencias de precio.</p>"
  }
  ${list("Errores", r.errors)}
  ${list("Productos de la web sin equivalente en el sistema", r.unmatchedCatalog)}
  ${list("Productos del sistema sin precio Fábrica activo", r.withoutFabricaPrice)}
  ${list("Productos ambiguos (revisar nombres)", r.ambiguous)}
  ${list("Productos con costo calculado (no se tocan)", r.skippedManaged)}
</div>`;
}

/** Envía el resumen por SMTP. Si no hay SMTP configurado, no hace nada (queda solo la notificación interna). */
export async function sendPriceSyncEmail(r: PriceSyncReport): Promise<void> {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, PRICE_SYNC_EMAIL_TO, MAIL_FROM } = process.env;
  if (!SMTP_HOST || !PRICE_SYNC_EMAIL_TO) return;
  const transport = nodemailer.createTransport({
    host: SMTP_HOST,
    port: Number(SMTP_PORT ?? 587),
    secure: Number(SMTP_PORT ?? 587) === 465,
    auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASS } : undefined,
  });
  await transport.sendMail({
    from: MAIL_FROM ?? SMTP_USER,
    to: PRICE_SYNC_EMAIL_TO,
    subject: buildPriceSyncSubject(r),
    html: buildPriceSyncHtml(r),
  });
}
