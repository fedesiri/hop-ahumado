/**
 * Cálculo del presupuesto. Réplica de la hoja "Presupuestos" del Excel "ALUMO | Sistema de costos":
 * es una función pura (sin base de datos) para que la vista previa, el guardado y la lectura den
 * exactamente el mismo resultado. Cada fórmula indica la celda del Excel de la que sale.
 */

export const MARGIN_WARNING_THRESHOLD = 0.15; // G14: "ganancia baja (<15%)"

export type ExtraSection = "AGREGADO" | "PACKAGING";

export const EXTRA_KINDS = [
  "TRANSPORTE",
  "SALSAS",
  "TABLA_REGALO",
  "PERSONAL",
  "HORAS_EXTRA",
  "HORAS_EQUIPO",
  "OTROS",
] as const;
export type ExtraKind = (typeof EXTRA_KINDS)[number];

/** Conceptos del paso 3 del Excel, en su orden. */
export const EXTRA_KIND_DEFAULTS: Record<ExtraKind, { concept: string; unit: string; charged: boolean; hourly: boolean }> = {
  TRANSPORTE: { concept: "Transporte", unit: "viaje", charged: true, hourly: false },
  SALSAS: { concept: "Salsas", unit: "pote", charged: true, hourly: false },
  TABLA_REGALO: { concept: "Tabla de regalo (la paga el cliente)", unit: "unidad", charged: true, hourly: false },
  PERSONAL: { concept: "Personal adicional", unit: "hs", charged: true, hourly: false },
  HORAS_EXTRA: { concept: "Horas extra cobradas al cliente", unit: "hs-hombre", charged: true, hourly: true },
  HORAS_EQUIPO: { concept: "Horas del equipo en el evento (no se cobran)", unit: "hs-hombre", charged: false, hourly: true },
  OTROS: { concept: "Otros", unit: "unidad", charged: true, hourly: false },
};

export interface CalcItemInput {
  productId: string;
  name: string;
  unit: string | null;
  channel: string;
  quantity: number;
  /** Precio unitario ya resuelto (manual, o carta del canal + % extra). null = no se vende por este canal. */
  unitPrice: number | null;
  /** Costo unitario de la receta. null = no se pudo calcular. */
  unitCost: number | null;
  /** Comisión del canal como fracción (S14). */
  commissionPct: number;
}

export interface CalcExtraInput {
  section: ExtraSection;
  kind: string;
  concept: string;
  quantity: number;
  unit: string;
  unitCost: number;
  /** Precio ya resuelto: manual, o al costo (E30), o 0 si el concepto no se cobra. */
  unitPrice: number;
  ruleId?: string | null;
}

export interface CalcInput {
  peopleCount: number | null;
  /** Fracción; negativa = recargo (F54). */
  discountPct: number;
  /** Precio final acordado: si es > 0 manda sobre el total calculado (F57). */
  finalPriceOverride: number | null;
  items: CalcItemInput[];
  extras: CalcExtraInput[];
}

export type LineWarning =
  | "NO_VENDE_CANAL"
  | "FALTA_CANTIDAD"
  | "SIN_COSTO"
  | "PRECIO_DEBAJO_COSTO"
  | "GANANCIA_BAJA"
  | "OK";

export const LINE_WARNING_TEXT: Record<LineWarning, string> = {
  NO_VENDE_CANAL: "⚠️ no se vende por este canal",
  FALTA_CANTIDAD: "⚠️ falta la cantidad",
  SIN_COSTO: "⚠️ sin costo cargado",
  PRECIO_DEBAJO_COSTO: "🔴 precio debajo del costo",
  GANANCIA_BAJA: "🟡 ganancia baja (<15%)",
  OK: "✔ OK",
};

export interface CalcLine {
  productId: string;
  name: string;
  unit: string | null;
  channel: string;
  quantity: number;
  unitPrice: number | null;
  unitCost: number | null;
  commissionPct: number;
  /** F14 */
  subtotal: number;
  /** L14 */
  costTotal: number;
  /** M14: ganancia sobre costo de la línea, descontada la comisión. null si no aplica. */
  marginPct: number | null;
  warning: LineWarning;
  warningText: string;
}

export interface CalcExtraLine extends CalcExtraInput {
  /** F30 / F41 */
  subtotal: number;
  /** L30 / L41 */
  costTotal: number;
}

export type QuoteStatus = "" | "PIERDE" | "BAJA" | "OK";

export const QUOTE_STATUS_TEXT: Record<QuoteStatus, string> = {
  "": "",
  PIERDE: "🔴 Este presupuesto PIERDE plata",
  BAJA: "🟡 Ganancia baja",
  OK: "🟢 OK",
};

export interface CalcTotals {
  /** F26 */
  subtotalProductos: number;
  /** F37 */
  subtotalAgregados: number;
  /** F48 */
  subtotalPackaging: number;
  /** F52 */
  subtotalAgregadosYPackaging: number;
  /** F53 */
  totalAntesDescuento: number;
  /** F55 */
  descuentoAplicado: number;
  /** F56 */
  calculatedTotal: number;
  /** F57 (0 = sin precio acordado) */
  finalPriceOverride: number;
  /** F58 */
  total: number;
  /** F59 */
  pricePerPerson: number | null;
  /** F62 */
  costProductos: number;
  /** F63 */
  costAgregadosYPackaging: number;
  /** F64 */
  comisiones: number;
  /** F65 */
  costoTotal: number;
  /** F66 */
  ganancia: number;
  /** F67 */
  gananciaPct: number;
  /** false si alguna línea de producto no tiene costo: la ganancia no es real y no se muestra. */
  costComplete: boolean;
  /** F68 (vacío si falta el costo de algún producto) */
  status: QuoteStatus;
  statusText: string;
}

export interface QuoteComputation {
  lines: CalcLine[];
  agregados: CalcExtraLine[];
  packaging: CalcExtraLine[];
  totals: CalcTotals;
}

const n = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);

export function computeLine(item: CalcItemInput): CalcLine {
  const priceIsNumber = item.unitPrice != null && Number.isFinite(item.unitPrice);
  const costIsNumber = item.unitCost != null && Number.isFinite(item.unitCost);
  const subtotal = priceIsNumber ? n(item.quantity) * (item.unitPrice as number) : 0; // F14
  const costTotal = costIsNumber ? n(item.quantity) * (item.unitCost as number) : 0; // L14
  const marginPct =
    subtotal === 0 || costTotal === 0 ? null : (subtotal * (1 - item.commissionPct) - costTotal) / costTotal; // M14

  let warning: LineWarning;
  if (!priceIsNumber) warning = "NO_VENDE_CANAL";
  else if (n(item.quantity) <= 0) warning = "FALTA_CANTIDAD";
  else if (!costIsNumber || (item.unitCost as number) <= 0) warning = "SIN_COSTO";
  else if ((item.unitPrice as number) < (item.unitCost as number)) warning = "PRECIO_DEBAJO_COSTO";
  else if (marginPct != null && marginPct < MARGIN_WARNING_THRESHOLD) warning = "GANANCIA_BAJA";
  else warning = "OK";

  return {
    productId: item.productId,
    name: item.name,
    unit: item.unit,
    channel: item.channel,
    quantity: item.quantity,
    unitPrice: priceIsNumber ? item.unitPrice : null,
    unitCost: costIsNumber ? item.unitCost : null,
    commissionPct: item.commissionPct,
    subtotal,
    costTotal,
    marginPct,
    warning,
    warningText: LINE_WARNING_TEXT[warning],
  };
}

function computeExtra(extra: CalcExtraInput): CalcExtraLine {
  return {
    ...extra,
    subtotal: n(extra.quantity) * n(extra.unitPrice),
    costTotal: n(extra.quantity) * n(extra.unitCost),
  };
}

export function computeQuote(input: CalcInput): QuoteComputation {
  const lines = input.items.map(computeLine);
  const agregados = input.extras.filter((e) => e.section === "AGREGADO").map(computeExtra);
  const packaging = input.extras.filter((e) => e.section === "PACKAGING").map(computeExtra);

  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  const subtotalProductos = sum(lines.map((l) => l.subtotal)); // F26
  const costProductos = sum(lines.map((l) => l.costTotal)); // L26 → F62
  const subtotalAgregados = sum(agregados.map((e) => e.subtotal)); // F37
  const subtotalPackaging = sum(packaging.map((e) => e.subtotal)); // F48
  const costAgregados = sum(agregados.map((e) => e.costTotal)); // L37
  const costPackaging = sum(packaging.map((e) => e.costTotal)); // L48

  const subtotalAgregadosYPackaging = subtotalAgregados + subtotalPackaging; // F52
  const totalAntesDescuento = subtotalProductos + subtotalAgregadosYPackaging; // F53
  const descuentoAplicado = totalAntesDescuento * n(input.discountPct); // F55
  const calculatedTotal = totalAntesDescuento - descuentoAplicado; // F56
  const finalPriceOverride = input.finalPriceOverride && input.finalPriceOverride > 0 ? input.finalPriceOverride : 0;
  const total = finalPriceOverride > 0 ? finalPriceOverride : calculatedTotal; // F58
  const pricePerPerson = input.peopleCount && input.peopleCount > 0 ? total / input.peopleCount : null; // F59

  const costAgregadosYPackaging = costAgregados + costPackaging; // F63
  // F64: la comisión de cada línea se aplica sobre su parte del total y se lleva al total final.
  const comisiones =
    totalAntesDescuento === 0
      ? 0
      : (sum(lines.map((l) => l.subtotal * l.commissionPct)) / totalAntesDescuento) * total;
  const costoTotal = costProductos + costAgregadosYPackaging + comisiones; // F65
  const ganancia = total - costoTotal; // F66
  const gananciaPct = costoTotal === 0 ? 0 : ganancia / costoTotal; // F67

  const costComplete = lines.length > 0 && lines.every((l) => (l.unitCost ?? 0) > 0);
  let status: QuoteStatus;
  if (total === 0 || !costComplete) status = "";
  else if (ganancia < 0) status = "PIERDE";
  else if (gananciaPct < MARGIN_WARNING_THRESHOLD) status = "BAJA";
  else status = "OK";

  return {
    lines,
    agregados,
    packaging,
    totals: {
      subtotalProductos,
      subtotalAgregados,
      subtotalPackaging,
      subtotalAgregadosYPackaging,
      totalAntesDescuento,
      descuentoAplicado,
      calculatedTotal,
      finalPriceOverride,
      total,
      pricePerPerson,
      costProductos,
      costAgregadosYPackaging,
      comisiones,
      costoTotal,
      ganancia,
      gananciaPct,
      costComplete,
      status,
      statusText: QUOTE_STATUS_TEXT[status],
    },
  };
}

// ---------------------------------------------------------------------------
// Packaging automático (paso 4 del Excel)
// ---------------------------------------------------------------------------

export const PACKAGING_DRIVERS = ["SANDWICHES", "EMPANADAS", "SAUCE_POTS", "GIFT_BOARDS"] as const;
export type PackagingDriver = (typeof PACKAGING_DRIVERS)[number];

export const PACKAGING_DRIVER_LABELS: Record<PackagingDriver, string> = {
  SANDWICHES: "sándwiches",
  EMPANADAS: "empanadas",
  SAUCE_POTS: "potes de salsa",
  GIFT_BOARDS: "tablas de regalo",
};

export interface ProductMetric {
  productId: string;
  /** kg de carne por unidad vendida (columna P). */
  meatKg: number;
  /** figazzas por unidad vendida (columna Q). */
  figazzas: number;
  /** potes de salsa por unidad vendida (columna R). */
  sauces: number;
  /** Cuenta como sándwich para el packaging (C106: Figazzas para Sandwichs). */
  isSandwich: boolean;
  /** Es empanada (C107: unidad "empanada"). */
  isEmpanada: boolean;
}

export interface PackagingComponent {
  /** Insumo del que se toma el costo (último costo cargado). */
  productId?: string | null;
  label?: string | null;
  /** Costo fijo, si no hay insumo o el insumo no tiene costo cargado. */
  fixedCost?: number | null;
}

export interface PackagingRule {
  id: string;
  name: string;
  unit: string;
  /** Cada ítem suma ROUNDUP(cantidad / perUnits); con perUnits = 1 suma la cantidad tal cual. */
  drivers: { driver: PackagingDriver; perUnits: number }[];
  components: PackagingComponent[];
}

export interface ReferenceTier {
  upToPeople: number;
  meatKg: number;
  empanadas: number;
  figazzas: number;
  sauces: number;
  /** Ganancia sobre costo sugerida (0.35 = 35%). */
  profitPct: number;
}

export interface DriverCounts {
  SANDWICHES: number;
  EMPANADAS: number;
  SAUCE_POTS: number;
  GIFT_BOARDS: number;
}

/** C106:C109 — cantidades según el pedido. */
export function computeDriverCounts(
  items: { productId: string; quantity: number }[],
  extras: { kind: string; quantity: number }[],
  metrics: ProductMetric[],
): DriverCounts {
  const byProduct = new Map(metrics.map((m) => [m.productId, m]));
  let sandwiches = 0;
  let empanadas = 0;
  for (const item of items) {
    const m = byProduct.get(item.productId);
    if (m?.isSandwich) sandwiches += n(item.quantity);
    if (m?.isEmpanada) empanadas += n(item.quantity);
  }
  const sumKind = (kind: ExtraKind) =>
    extras.filter((e) => e.kind === kind).reduce((a, e) => a + n(e.quantity), 0);
  return {
    SANDWICHES: sandwiches,
    EMPANADAS: empanadas,
    SAUCE_POTS: sumKind("SALSAS"),
    GIFT_BOARDS: sumKind("TABLA_REGALO"),
  };
}

/** Cantidad automática de una regla de packaging (C41:C47). */
export function packagingAutoQuantity(rule: PackagingRule, counts: DriverCounts): number {
  return rule.drivers.reduce((acc, d) => {
    const count = counts[d.driver] ?? 0;
    if (!d.perUnits || d.perUnits <= 1) return acc + count;
    return acc + Math.ceil(count / d.perUnits);
  }, 0);
}

// ---------------------------------------------------------------------------
// Control sugerido vs cotizado (filas 72-77 del Excel)
// ---------------------------------------------------------------------------

export interface ControlRow {
  key: "meat" | "empanadas" | "figazzas" | "sauces";
  label: string;
  unit: string;
  suggested: number;
  quoted: number;
  /** cotizado − sugerido */
  difference: number;
}

export interface ControlResult {
  tier: ReferenceTier;
  /** Texto "hasta N personas". */
  tierLabel: string;
  rows: ControlRow[];
}

/** O5: tramo exacto, o el siguiente hacia arriba; si se pasa, el último. */
export function pickTier(peopleCount: number, tiers: ReferenceTier[]): ReferenceTier | null {
  if (tiers.length === 0) return null;
  const sorted = [...tiers].sort((a, b) => a.upToPeople - b.upToPeople);
  return sorted.find((t) => t.upToPeople >= peopleCount) ?? sorted[sorted.length - 1];
}

export function computeControl(
  peopleCount: number | null,
  items: { productId: string; quantity: number }[],
  extras: { kind: string; quantity: number }[],
  metrics: ProductMetric[],
  tiers: ReferenceTier[],
): ControlResult | null {
  if (!peopleCount || peopleCount <= 0) return null;
  const tier = pickTier(peopleCount, tiers);
  if (!tier) return null;
  const byProduct = new Map(metrics.map((m) => [m.productId, m]));
  let meat = 0;
  let empanadas = 0;
  let figazzas = 0;
  let sauces = 0;
  for (const item of items) {
    const m = byProduct.get(item.productId);
    if (!m) continue;
    meat += n(item.quantity) * n(m.meatKg); // D73
    figazzas += n(item.quantity) * n(m.figazzas); // D75
    sauces += n(item.quantity) * n(m.sauces); // D76
    if (m.isEmpanada) empanadas += n(item.quantity); // D74
  }
  sauces += extras.filter((e) => e.kind === "SALSAS").reduce((a, e) => a + n(e.quantity), 0); // D76: + C31
  const row = (key: ControlRow["key"], label: string, unit: string, suggested: number, quoted: number): ControlRow => ({
    key,
    label,
    unit,
    suggested,
    quoted,
    difference: quoted - suggested,
  });
  return {
    tier,
    tierLabel: `hasta ${tier.upToPeople} personas`,
    rows: [
      row("meat", "Carne", "kg", tier.meatKg, meat),
      row("empanadas", "Empanadas", "u", tier.empanadas, empanadas),
      row("figazzas", "Figazzas", "u", tier.figazzas, figazzas),
      row("sauces", "Salsas (potes)", "u", tier.sauces, sauces),
    ],
  };
}

/** Valores de la hoja "Presupuestos" (TABLA DE REFERENCIA y AJUSTES DE PACKAGING). */
export const DEFAULT_TIERS: ReferenceTier[] = [
  { upToPeople: 10, meatKg: 1, empanadas: 10, figazzas: 30, sauces: 3, profitPct: 0.4 },
  { upToPeople: 15, meatKg: 2, empanadas: 15, figazzas: 60, sauces: 6, profitPct: 0.4 },
  { upToPeople: 20, meatKg: 3, empanadas: 20, figazzas: 90, sauces: 9, profitPct: 0.35 },
  { upToPeople: 30, meatKg: 4, empanadas: 30, figazzas: 120, sauces: 12, profitPct: 0.35 },
  { upToPeople: 40, meatKg: 5, empanadas: 40, figazzas: 150, sauces: 15, profitPct: 0.3 },
  { upToPeople: 50, meatKg: 7, empanadas: 50, figazzas: 210, sauces: 18, profitPct: 0.3 },
  { upToPeople: 60, meatKg: 8, empanadas: 60, figazzas: 240, sauces: 21, profitPct: 0.25 },
  { upToPeople: 80, meatKg: 10, empanadas: 80, figazzas: 300, sauces: 24, profitPct: 0.25 },
  { upToPeople: 100, meatKg: 13, empanadas: 100, figazzas: 390, sauces: 27, profitPct: 0.25 },
];

export const DEFAULT_PACKAGING_RULES: PackagingRule[] = [
  { id: "aluminio", name: "Aluminio para sándwiches (1 hoja cada 2)", unit: "unidad", drivers: [{ driver: "SANDWICHES", perUnits: 2 }], components: [{ label: "Aluminio térmico hamburguesa 30x40" }] },
  { id: "etiqueta-sandwich", name: "Etiquetas de sándwiches (1 por unidad)", unit: "unidad", drivers: [{ driver: "SANDWICHES", perUnits: 1 }], components: [{ label: "Sticker o etiqueta" }] },
  { id: "cajas", name: "Cajas", unit: "unidad", drivers: [{ driver: "SANDWICHES", perUnits: 30 }, { driver: "EMPANADAS", perUnits: 15 }], components: [{ label: "Caja" }] },
  { id: "potes", name: "Potes y tapas para salsas", unit: "unidad", drivers: [{ driver: "SAUCE_POTS", perUnits: 1 }], components: [{ label: "Pote con tapa" }] },
  { id: "etiqueta-pote", name: "Etiquetas de potes de salsa", unit: "unidad", drivers: [{ driver: "SAUCE_POTS", perUnits: 1 }], components: [{ label: "Sticker o etiqueta" }] },
  { id: "bolsa-potes", name: "Bolsa de papel madera para potes", unit: "unidad", drivers: [{ driver: "SAUCE_POTS", perUnits: 6 }], components: [{ label: "Bolsa para potes de salsa" }] },
  {
    id: "tabla-regalo",
    name: "Packaging de la tabla de regalo",
    unit: "unidad",
    drivers: [{ driver: "GIFT_BOARDS", perUnits: 1 }],
    components: [{ label: "Bolsa de la tabla" }, { label: "Tarjeta de la tabla" }, { label: "Etiqueta papel madera de la tabla", fixedCost: 500 }],
  },
];
