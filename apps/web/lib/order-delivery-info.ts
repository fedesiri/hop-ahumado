/**
 * Datos de entrega del pedido (hora, dirección, retiro, contacto, cobro).
 *
 * No hay columnas nuevas: se guardan dentro del mismo campo `comment` de la orden, como un bloque
 * de texto legible al principio, seguido del comentario libre tal cual lo escribió el usuario:
 *
 *   == DATOS DE ENTREGA ==
 *   Modalidad: Envío
 *   Hora: 18:30
 *   ...
 *   ==
 *   <comentario libre>
 *
 * `buildOrderComment` arma el texto para guardar y `parseOrderComment` lo vuelve a separar
 * (lo usa el "Copiar pedido" del listado). Un comentario sin bloque se devuelve intacto.
 */

export type DeliveryMode = "" | "envio" | "retira";
export type DeliveryPayment = "" | "pagado" | "efectivo" | "transferencia";

export type DeliveryInfo = {
  mode: DeliveryMode;
  time: string; // HH:mm
  address: string;
  reference: string; // piso, timbre, entre calles, etc.
  receiver: string;
  phone: string;
  payment: DeliveryPayment;
};

export const EMPTY_DELIVERY_INFO: DeliveryInfo = {
  mode: "",
  time: "",
  address: "",
  reference: "",
  receiver: "",
  phone: "",
  payment: "",
};

export const DELIVERY_MODE_LABELS: Record<Exclude<DeliveryMode, "">, string> = {
  envio: "Envío a domicilio",
  retira: "Retira en local",
};

export const DELIVERY_PAYMENT_LABELS: Record<Exclude<DeliveryPayment, "">, string> = {
  pagado: "Ya pagado",
  efectivo: "Cobrar en efectivo al entregar",
  transferencia: "Cobrar por transferencia",
};

const HEADER = "== DATOS DE ENTREGA ==";
const FOOTER = "==";

const KEYS = {
  mode: "Modalidad",
  time: "Hora",
  address: "Dirección",
  reference: "Referencia",
  receiver: "Recibe",
  phone: "Teléfono",
  payment: "Cobro",
} as const;

function clean(value: string) {
  // Una sola línea por dato: así el bloque se puede volver a leer sin ambigüedad.
  return value.replace(/\s*\n\s*/g, " ").trim();
}

export function hasDeliveryInfo(info: DeliveryInfo): boolean {
  return Object.values(info).some((v) => v.trim() !== "");
}

/** Texto final para guardar en `comment`. `undefined` si no hay nada que guardar. */
export function buildOrderComment(info: DeliveryInfo, freeComment: string): string | undefined {
  const free = freeComment.trim();
  if (!hasDeliveryInfo(info)) return free || undefined;

  const lines: string[] = [HEADER];
  if (info.mode) lines.push(`${KEYS.mode}: ${DELIVERY_MODE_LABELS[info.mode]}`);
  if (info.time) lines.push(`${KEYS.time}: ${clean(info.time)}`);
  // Si retira, la dirección no aplica.
  if (info.mode !== "retira" && clean(info.address)) lines.push(`${KEYS.address}: ${clean(info.address)}`);
  if (info.mode !== "retira" && clean(info.reference)) lines.push(`${KEYS.reference}: ${clean(info.reference)}`);
  if (clean(info.receiver)) lines.push(`${KEYS.receiver}: ${clean(info.receiver)}`);
  if (clean(info.phone)) lines.push(`${KEYS.phone}: ${clean(info.phone)}`);
  if (info.payment) lines.push(`${KEYS.payment}: ${DELIVERY_PAYMENT_LABELS[info.payment]}`);
  lines.push(FOOTER);

  return free ? `${lines.join("\n")}\n${free}` : lines.join("\n");
}

/** Separa el bloque de entrega (si existe) del comentario libre. */
export function parseOrderComment(comment: string | null | undefined): {
  /** Pares etiqueta/valor en orden, listos para mostrar. */
  entries: { label: string; value: string }[];
  /** Comentario libre (sin el bloque). */
  freeComment: string;
} {
  const text = (comment ?? "").trim();
  if (!text.startsWith(HEADER)) return { entries: [], freeComment: text };

  const lines = text.split("\n");
  const end = lines.findIndex((l, i) => i > 0 && l.trim() === FOOTER);
  if (end === -1) return { entries: [], freeComment: text };

  const entries = lines
    .slice(1, end)
    .map((line) => {
      const idx = line.indexOf(":");
      if (idx === -1) return null;
      const label = line.slice(0, idx).trim();
      const value = line.slice(idx + 1).trim();
      return label && value ? { label, value } : null;
    })
    .filter((e): e is { label: string; value: string } => e !== null);

  return { entries, freeComment: lines.slice(end + 1).join("\n").trim() };
}

function invert<T extends string>(labels: Record<T, string>, label: string): T | "" {
  const hit = (Object.keys(labels) as T[]).find((k) => labels[k] === label);
  return hit ?? "";
}

/** Inversa de `buildOrderComment`: devuelve los campos del formulario y el comentario libre. */
export function parseOrderCommentToForm(comment: string | null | undefined): {
  info: DeliveryInfo;
  freeComment: string;
} {
  const { entries, freeComment } = parseOrderComment(comment);
  const info: DeliveryInfo = { ...EMPTY_DELIVERY_INFO };
  for (const { label, value } of entries) {
    switch (label) {
      case KEYS.mode: info.mode = invert(DELIVERY_MODE_LABELS, value); break;
      case KEYS.time: info.time = value; break;
      case KEYS.address: info.address = value; break;
      case KEYS.reference: info.reference = value; break;
      case KEYS.receiver: info.receiver = value; break;
      case KEYS.phone: info.phone = value; break;
      case KEYS.payment: info.payment = invert(DELIVERY_PAYMENT_LABELS, value); break;
    }
  }
  return { info, freeComment };
}
