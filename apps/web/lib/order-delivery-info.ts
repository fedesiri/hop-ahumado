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
const PRICING_HEADER = "== PRECIO ACORDADO ==";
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

export type PricingExtra = { concept: string; amount: string };

export type PricingInfo = {
  /** Total de la lista de precios antes de agregados y ajustes (referencia). */
  listTotal: number;
  extras: PricingExtra[];
  /** Total que se cobra. */
  finalTotal: number;
};

const EXTRA_PREFIX = "Agregado - ";

/** Texto final para guardar en `comment`. `undefined` si no hay nada que guardar. */
export function buildOrderComment(
  info: DeliveryInfo,
  freeComment: string,
  pricing?: PricingInfo | null,
): string | undefined {
  const free = freeComment.trim();
  const blocks: string[] = [];

  if (hasDeliveryInfo(info)) {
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
    blocks.push(lines.join("\n"));
  }

  if (pricing) {
    const lines: string[] = [PRICING_HEADER, `Lista: ${round2(pricing.listTotal)}`];
    for (const e of pricing.extras) {
      const concept = clean(e.concept).replace(/:/g, "");
      const amount = Number(e.amount);
      if (concept && Number.isFinite(amount) && amount !== 0) lines.push(`${EXTRA_PREFIX}${concept}: ${round2(amount)}`);
    }
    lines.push(`Precio final: ${round2(pricing.finalTotal)}`, FOOTER);
    blocks.push(lines.join("\n"));
  }

  if (free) blocks.push(free);
  return blocks.length > 0 ? blocks.join("\n") : undefined;
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

function readBlock(lines: string[], start: number): { entries: { label: string; value: string }[]; next: number } | null {
  const end = lines.findIndex((l, i) => i > start && l.trim() === FOOTER);
  if (end === -1) return null;
  const entries = lines
    .slice(start + 1, end)
    .map((line) => {
      const idx = line.indexOf(":");
      if (idx === -1) return null;
      const label = line.slice(0, idx).trim();
      const value = line.slice(idx + 1).trim();
      return label && value ? { label, value } : null;
    })
    .filter((e): e is { label: string; value: string } => e !== null);
  return { entries, next: end + 1 };
}

/** Separa los bloques (entrega, precio acordado) del comentario libre. */
export function parseOrderComment(comment: string | null | undefined): {
  /** Datos de entrega: pares etiqueta/valor en orden, listos para mostrar. */
  entries: { label: string; value: string }[];
  /** Precio acordado: pares etiqueta/valor (valores numéricos crudos). */
  pricingEntries: { label: string; value: string }[];
  /** Comentario libre (sin los bloques). */
  freeComment: string;
} {
  const text = (comment ?? "").trim();
  const lines = text.split("\n");
  let entries: { label: string; value: string }[] = [];
  let pricingEntries: { label: string; value: string }[] = [];
  let i = 0;
  while (i < lines.length) {
    const head = lines[i].trim();
    if (head !== HEADER && head !== PRICING_HEADER) break;
    const block = readBlock(lines, i);
    if (!block) break;
    if (head === HEADER) entries = block.entries;
    else pricingEntries = block.entries;
    i = block.next;
  }
  return { entries, pricingEntries, freeComment: lines.slice(i).join("\n").trim() };
}

function invert<T extends string>(labels: Record<T, string>, label: string): T | "" {
  const hit = (Object.keys(labels) as T[]).find((k) => labels[k] === label);
  return hit ?? "";
}

/** Inversa de `buildOrderComment`: devuelve los campos del formulario y el comentario libre. */
export function parseOrderCommentToForm(comment: string | null | undefined): {
  info: DeliveryInfo;
  freeComment: string;
  extras: PricingExtra[];
  /** Precio final acordado guardado (vacío si no había). */
  agreedTotal: string;
} {
  const { entries, pricingEntries, freeComment } = parseOrderComment(comment);
  const extras: PricingExtra[] = [];
  let agreedTotal = "";
  for (const { label, value } of pricingEntries) {
    if (label.startsWith(EXTRA_PREFIX)) extras.push({ concept: label.slice(EXTRA_PREFIX.length), amount: value });
    else if (label === "Precio final") agreedTotal = value;
  }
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
  return { info, freeComment, extras, agreedTotal };
}
