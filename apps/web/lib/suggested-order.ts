import type { Order } from "@/lib/types";

/** Cuántos de los últimos pedidos se miran para armar la sugerencia. */
export const SUGGESTION_WINDOW = 6;

export interface SuggestedLine {
  productId: string;
  name: string;
  unit: string;
  /** Producido antes de vender: al vender descuenta el propio producto y no sus ingredientes. */
  producedToStock: boolean;
  /** Cantidad sugerida (mediana de lo que pidió cuando lo pidió). */
  quantity: number;
  /** En cuántos de los pedidos analizados apareció. */
  appearances: number;
  /** Último precio unitario que pagó (para cuando no hay precio vigente). */
  lastPrice: number | null;
}

export interface OrderSuggestion {
  lines: SuggestedLine[];
  /** true cuando no hay productos habituales y se repite el último pedido. */
  basedOnLastOrder: boolean;
  /** Cantidad de pedidos analizados. */
  ordersAnalyzed: number;
  /** Lista de precios que más usó (mayorista, minorista…). */
  priceListType: string | null;
  /** Cada cuántos días suele pedir (mediana entre entregas); null si hay pocos pedidos. */
  intervalDays: number | null;
  lastOrderAt: Date | null;
  /** Fecha estimada del próximo pedido; null si no se puede estimar. */
  nextOrderAt: Date | null;
}

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function mostCommon(values: string[]): string | null {
  const counts = new Map<string, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  let best: string | null = null;
  let bestN = 0;
  for (const [v, n] of counts) {
    if (n > bestN) {
      best = v;
      bestN = n;
    }
  }
  return best;
}

function orderDate(o: Order): Date {
  return new Date(o.deliveryDate ?? o.createdAt);
}

/** Cantidades en unidades enteras; en kg/L se redondea a medios. */
function roundQuantity(q: number, unit: string): number {
  if (unit === "KG" || unit === "L") return Math.max(0.5, Math.round(q * 2) / 2);
  return Math.max(1, Math.round(q));
}

/**
 * Arma un pedido sugerido con lo que el cliente suele pedir: toma los últimos pedidos (sin cancelados
 * ni consignaciones), se queda con los productos que aparecen en al menos la mitad de ellos y propone
 * la cantidad habitual (mediana). Además estima cada cuánto pide y cuándo le tocaría el próximo.
 */
export function buildOrderSuggestion(orders: Order[]): OrderSuggestion | null {
  const valid = orders
    .filter((o) => !o.cancelledAt && !o.isConsignment && (o.orderItems?.length ?? 0) > 0)
    .sort((a, b) => orderDate(b).getTime() - orderDate(a).getTime());
  if (valid.length === 0) return null;

  const recent = valid.slice(0, SUGGESTION_WINDOW);
  const minAppearances = Math.ceil(recent.length / 2);

  const byProduct = new Map<
    string,
    { name: string; unit: string; producedToStock: boolean; quantities: number[]; lastPrice: number | null }
  >();
  for (const order of recent) {
    // Un mismo producto puede venir en dos líneas del pedido: se suma por pedido.
    const perOrder = new Map<string, number>();
    for (const item of order.orderItems ?? []) {
      perOrder.set(item.productId, (perOrder.get(item.productId) ?? 0) + Number(item.quantity));
    }
    for (const [productId, qty] of perOrder) {
      const item = order.orderItems!.find((i) => i.productId === productId)!;
      const entry = byProduct.get(productId) ?? {
        name: item.product?.name ?? "Producto",
        unit: item.product?.unit ?? "UNIT",
        producedToStock: !!item.product?.producedToStock,
        quantities: [],
        lastPrice: null,
      };
      entry.quantities.push(qty);
      // recent va de más nuevo a más viejo: el primer precio que se ve es el último pagado
      if (entry.lastPrice === null && item.price !== null && item.price !== undefined) {
        entry.lastPrice = Number(item.price);
      }
      byProduct.set(productId, entry);
    }
  }

  const lines: SuggestedLine[] = [];
  for (const [productId, e] of byProduct) {
    if (e.quantities.length < minAppearances) continue;
    lines.push({
      productId,
      name: e.name,
      unit: e.unit,
      producedToStock: e.producedToStock,
      quantity: roundQuantity(median(e.quantities), e.unit),
      appearances: e.quantities.length,
      lastPrice: e.lastPrice,
    });
  }
  lines.sort((a, b) => b.appearances - a.appearances || b.quantity - a.quantity || a.name.localeCompare(b.name));

  // Si ningún producto se repite lo suficiente (pedidos muy variados), se propone repetir el último pedido.
  let basedOnLastOrder = false;
  if (lines.length === 0) {
    basedOnLastOrder = true;
    for (const item of recent[0].orderItems ?? []) {
      const existing = lines.find((l) => l.productId === item.productId);
      if (existing) {
        existing.quantity += Number(item.quantity);
        continue;
      }
      lines.push({
        productId: item.productId,
        name: item.product?.name ?? "Producto",
        unit: item.product?.unit ?? "UNIT",
        producedToStock: !!item.product?.producedToStock,
        quantity: Number(item.quantity),
        appearances: 1,
        lastPrice: item.price !== null && item.price !== undefined ? Number(item.price) : null,
      });
    }
  }

  const dates = valid.map(orderDate); // más nuevo primero
  let intervalDays: number | null = null;
  if (dates.length >= 3) {
    const gaps: number[] = [];
    for (let i = 0; i < Math.min(dates.length - 1, 8); i++) {
      const days = (dates[i].getTime() - dates[i + 1].getTime()) / 86_400_000;
      if (days >= 1) gaps.push(days);
    }
    if (gaps.length >= 2) intervalDays = Math.round(median(gaps));
  }
  const lastOrderAt = dates[0];
  const nextOrderAt = intervalDays ? new Date(lastOrderAt.getTime() + intervalDays * 86_400_000) : null;

  const listTypes = recent.map((o) => o.priceListType).filter((t): t is string => !!t);

  return {
    lines,
    basedOnLastOrder,
    ordersAnalyzed: recent.length,
    priceListType: mostCommon(listTypes),
    intervalDays,
    lastOrderAt,
    nextOrderAt,
  };
}

/** Stock con el que se contrasta la sugerencia. */
export interface StockContext {
  /** Existencia por producto (sumada en todas las ubicaciones de la línea). */
  balances: Record<string, number>;
  /** Receta por producto: ingrediente y cantidad por unidad vendida. */
  recipes: Record<string, { ingredientId: string; quantity: number }[]>;
  /** Nombres de productos e insumos, para explicar qué falta. */
  names: Record<string, string>;
  /** Insumos que no frenan el pedido (packaging y descartables: su stock no es confiable). */
  ignored: Set<string>;
}

/** Qué se descuenta al vender 1 unidad de la línea (misma regla que usa el servidor al crear el pedido). */
function stockTargets(line: SuggestedLine, ctx: Pick<StockContext, "recipes" | "ignored">): { productId: string; perUnit: number }[] {
  const recipe = ctx.recipes[line.productId];
  const all =
    line.producedToStock || !recipe?.length
      ? [{ productId: line.productId, perUnit: 1 }]
      : recipe.map((r) => ({ productId: r.ingredientId, perUnit: Number(r.quantity) }));
  // El propio producto siempre cuenta; solo se descartan insumos de packaging.
  return all.filter((t) => t.productId === line.productId || !ctx.ignored.has(t.productId));
}

const stepFor = (unit: string) => (unit === "KG" || unit === "L" ? 0.5 : 1);

/** Máximo que se puede vender de la línea con el stock indicado y qué insumo lo limita. */
function maxSellable(
  line: SuggestedLine,
  available: Record<string, number>,
  ctx: StockContext,
): { max: number; limiter: string | null } {
  const step = stepFor(line.unit);
  let max = Infinity;
  let limiter: string | null = null;
  for (const t of stockTargets(line, ctx)) {
    if (t.perUnit <= 0) continue;
    const can = Math.floor((Math.max(0, available[t.productId] ?? 0) / t.perUnit + 1e-9) / step) * step;
    if (can < max) {
      max = can;
      limiter = ctx.names[t.productId] ?? null;
    }
  }
  return Number.isFinite(max) ? { max, limiter } : { max: 0, limiter: null };
}

/** Cuánto hay disponible de cada línea considerándola sola, y qué insumo la limita. */
export function availableByLine(
  lines: SuggestedLine[],
  ctx: StockContext,
): Record<string, { max: number; limiter: string | null }> {
  return Object.fromEntries(lines.map((l) => [l.productId, maxSellable(l, ctx.balances, ctx)]));
}

/**
 * Recorta las cantidades pedidas a lo que alcanza con el stock. Se reparte en orden (primero lo que más
 * pide), descontando lo ya reservado, así dos productos que comparten ingrediente no se pisan.
 */
export function fitQuantitiesToStock(
  lines: SuggestedLine[],
  wanted: Record<string, number>,
  ctx: StockContext,
): Record<string, number> {
  const remaining = { ...ctx.balances };
  const out: Record<string, number> = {};
  for (const line of lines) {
    const qty = Math.min(wanted[line.productId] ?? 0, maxSellable(line, remaining, ctx).max);
    out[line.productId] = Math.max(0, qty);
    for (const t of stockTargets(line, ctx)) {
      remaining[t.productId] = (remaining[t.productId] ?? 0) - out[line.productId] * t.perUnit;
    }
  }
  return out;
}
