/**
 * Precio acordado con el cliente: el total que se cobra puede diferir de la suma de la lista
 * (agregados como transporte o packaging, redondeo, descuento). El sistema exige que la suma de
 * líneas sea igual al total de la orden, así que la diferencia se reparte en proporción entre
 * los precios unitarios de las líneas y la última línea absorbe el resto de centavos.
 */
export type PriceLine = { productId: string; quantity: number; price: number };

const r2 = (n: number) => Math.round(n * 100) / 100;

export function sumLines(lines: PriceLine[]): number {
  return lines.reduce((acc, l) => acc + Number(l.quantity) * Number(l.price), 0);
}

export function distributeAgreedTotal<T extends PriceLine>(lines: T[], target: number): T[] {
  const listTotal = sumLines(lines);
  if (lines.length === 0 || listTotal <= 0 || !Number.isFinite(target) || target <= 0) return lines;
  const factor = target / listTotal;
  const next = lines.map((l) => ({ ...l, price: r2(Number(l.price) * factor) }));

  // La línea de mayor importe absorbe el resto para que la suma sea exacta.
  const residual = target - sumLines(next);
  let idx = 0;
  next.forEach((l, i) => {
    if (l.quantity * l.price > next[idx].quantity * next[idx].price) idx = i;
  });
  const q = Number(next[idx].quantity);
  if (q > 0) next[idx] = { ...next[idx], price: Math.round((next[idx].price + residual / q) * 10000) / 10000 };
  return next;
}

export type ExtraInput = { concept: string; amount: string };

export function sumExtras(extras: ExtraInput[]): number {
  return extras.reduce((acc, e) => {
    const n = Number(e.amount);
    return acc + (e.concept.trim() && Number.isFinite(n) ? n : 0);
  }, 0);
}

/**
 * Total a cobrar si hay agregados o un precio acordado; `null` si la orden va a precio de lista.
 * El precio acordado escrito a mano manda; si no, es lista + agregados.
 */
export function resolveFinalTotal(listTotal: number, extras: ExtraInput[], agreedTotal: string): number | null {
  const agreed = Number(agreedTotal);
  if (agreedTotal.trim() !== "" && Number.isFinite(agreed) && agreed > 0) return r2(agreed);
  const extrasTotal = sumExtras(extras);
  if (extrasTotal === 0) return null;
  const total = r2(listTotal + extrasTotal);
  return total > 0 ? total : null;
}
