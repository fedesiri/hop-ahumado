// Common types for API responses and entities

import type { PriceType } from "./order-calculator/price-types";

export interface PaginationMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface PaginatedResponse<T> {
  data: T[];
  meta: PaginationMeta;
}

export interface HealthResponse {
  status: string;
}

// Enums
export enum BusinessLine {
  MEAT = "MEAT",
  BEER = "BEER",
}

export enum PaymentMethod {
  CASH = "CASH",
  CARD = "CARD",
}

export enum OrderPaymentStatus {
  UNPAID = "UNPAID",
  PARTIALLY_PAID = "PARTIALLY_PAID",
  PAID = "PAID",
  PENDING_PRICING = "PENDING_PRICING",
  /** Consignación: lo vendido está pagado, pero quedan unidades en consignación sin cerrar. */
  OPEN_CONSIGNMENT = "OPEN_CONSIGNMENT",
  CANCELLED = "CANCELLED",
}

export enum StockMovementType {
  IN = "IN",
  OUT = "OUT",
  ADJUSTMENT = "ADJUSTMENT",
  TRANSFER = "TRANSFER",
}

export enum ProductUnit {
  UNIT = "UNIT",
  KG = "KG",
  G = "G",
  L = "L",
  ML = "ML",
}

// Entities
export interface BusinessLineEntity {
  id: string;
  name: string;
  slug: string;
  createdAt: string;
}

export interface Category {
  id: string;
  name: string;
  businessLineId: string;
}

export interface DistributorSuggestedOrderItem {
  productId: string;
  name: string;
  format: "LITER" | "HALF_LITER";
  currentStock: number;
  targetUnits: number;
  targetBoxes: number;
  suggestedUnits: number;
  suggestedBoxes: number;
  isDeactivated: boolean;
  unitCost: number | null;
  costRecordedAt: string | null;
  lineApproximateTotal: number | null;
  /** Solo modo "sales": unidades vendidas en la ventana, % de su formato y si es de los más vendidos. */
  salesUnits: number | null;
  salesSharePct: number | null;
  isTopSeller: boolean | null;
}

export interface DistributorSuggestedOrderCostSummary {
  approximateTotal: number;
  orderLinesWithSuggestedUnits: number;
  orderLinesWithCost: number;
  orderLinesMissingCost: number;
  missingCostProductNames: string[];
  basis: string;
}

export interface DistributorSuggestedOrderUnknown {
  productId: string;
  name: string;
  unit: string;
  currentStock: number;
  isDeactivated: boolean;
}

export interface DistributorSuggestedOrderCase {
  productId: string;
  name: string;
  currentStock: number;
  isDeactivated: boolean;
  unitCost: number | null;
  costRecordedAt: string | null;
}

export interface DistributorSuggestedOrderResponse {
  parameters: {
    categoryName: string;
    literTargetBoxes: number;
    halfLiterTargetBoxes: number;
    unitsPerBox: number;
    mode: "targets" | "sales";
    salesDays: number | null;
    salesCoveragePct: number | null;
    salesFallbackFormats: Array<"LITER" | "HALF_LITER">;
  };
  items: DistributorSuggestedOrderItem[];
  unknownFormat: DistributorSuggestedOrderUnknown[];
  cases: DistributorSuggestedOrderCase[];
  costSummary: DistributorSuggestedOrderCostSummary;
  copyText: string;
}

export type StockValuationMixSource = "product" | "global" | "none";

export interface StockValuationRow {
  productId: string;
  name: string;
  unit: string;
  quantity: number;
  factoryPrice: number | null;
  retailPrice: number | null;
  wholesalePrice: number | null;
  retailShare: number | null;
  wholesaleShare: number | null;
  mixSource: StockValuationMixSource;
  factoryValue: number;
  retailValue: number;
  wholesaleValue: number;
  expectedValue: number | null;
}

export interface StockValuationResponse {
  asOf: string;
  isToday: boolean;
  totals: {
    factory: number;
    retail: number;
    wholesale: number;
    expected: number | null;
  };
  mix: {
    retailUnits: number;
    wholesaleUnits: number;
    retailPct: number | null;
    wholesalePct: number | null;
    otherListUnits: number;
    unclassifiedUnits: number;
    inferredUnits: number;
  };
  warnings: {
    negativeStockProducts: string[];
    missingPriceProducts: string[];
    estimatedPriceProducts: string[];
  };
  rows: StockValuationRow[];
}

export interface StockLocation {
  id: string;
  name: string;
  isDefault: boolean;
  businessLineId: string | null;
  createdAt: string;
}

export interface Product {
  id: string;
  businessLineId: string;
  name: string;
  unit: ProductUnit;
  description?: string | null;
  categoryId?: string | null;
  sku?: string | null;
  barcode?: string | null;
  stock: number;
  /** Se produce antes de vender: al vender solo baja el propio producto. */
  producedToStock?: boolean;
  deactivationDate?: string | null;
  createdAt: string;
  updatedAt: string;
  category?: Category | null;
}

export interface StockBalanceRow {
  id: string;
  productId: string;
  locationId: string;
  quantity: number;
  weightKg?: number | null;
  product?: Pick<Product, "id" | "name" | "unit">;
}

export interface User {
  id: string;
  name: string;
  email: string;
  createdAt: string;
  updatedAt: string;
}

export interface Customer {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export enum InteractionChannel {
  CALL = "CALL",
  EMAIL = "EMAIL",
  WHATSAPP = "WHATSAPP",
  MEETING = "MEETING",
  OTHER = "OTHER",
}

export interface CustomerProfile {
  id: string;
  customerId: string;
  contactName?: string | null;
  phone?: string | null;
  email?: string | null;
  customerType?: string | null;
  status?: string | null;
  source?: string | null;
  responsibleId?: string | null;
  generalNotes?: string | null;
  nextFollowUpAt?: string | null;
  createdAt: string;
  updatedAt: string;
  customer?: Customer;
  responsible?: User | null;
}

export interface CustomerInteraction {
  id: string;
  profileId: string;
  channel?: InteractionChannel | null;
  date: string;
  notes?: string | null;
  nextStep?: string | null;
  createdAt: string;
  profile?: CustomerProfile & { customer?: Customer };
}

export interface CustomerOpportunity {
  id: string;
  customerProfileId: string;
  stage?: string | null;
  estimatedValue?: number | null;
  expectedClosingDate?: string | null;
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
  customerProfile?: CustomerProfile & { customer?: Customer };
}

export interface CrmCustomerListItem {
  /** ID del perfil CRM (null si el cliente aún no tiene perfil) */
  profileId: string | null;
  customerId: string;
  customerName: string;
  contactName: string | null;
  phone: string | null;
  email: string | null;
  customerType: string | null;
  status: string | null;
  source: string | null;
  responsibleId: string | null;
  responsibleName: string | null;
  nextFollowUpAt: string | null;
  /** max(pedidos: última entrega, CRM: última interacción) */
  lastContactAt: string | null;
  lastOrderDeliveryAt: string | null;
  lastInteractionAt: string | null;
  daysSinceLastContact: number | null;
}

export interface Price {
  id: string;
  productId: string;
  value: number;
  description?: string | null;
  createdAt: string;
  updatedAt: string;
  deactivatedAt?: string | null;
  product?: Product;
}

export interface Cost {
  id: string;
  productId: string;
  value: number;
  createdAt: string;
  updatedAt: string;
  /** Presente cuando el backend devuelve registros históricos (costo archivado). */
  deactivatedAt?: string | null;
  product?: Product;
}

export interface Expense {
  id: string;
  businessLineId: string;
  amount: number;
  method: PaymentMethod;
  description?: string | null;
  createdAt: string;
  groupId: string;
}

export interface TreasuryBaseline {
  openingCash: number;
  openingCard: number;
  deltaSince: string;
  updatedAt: string;
}

export interface DashboardCash {
  deltaCashIn: number;
  deltaCashOut: number;
  deltaCardIn: number;
  deltaCardOut: number;
  balanceCash: number;
  balanceCard: number;
  total: number;
}

export interface DashboardPendingDelivery {
  id: string;
  customer: { id: string; name: string } | null;
  total: number;
  paymentStatus: string;
  deliveryDate: string;
  createdAt: string;
}

export interface DashboardLowStockProduct {
  id: string;
  name: string;
  stock: number;
  unit: string;
  category: { name: string } | null;
}

export interface DashboardResponse {
  totalOrders: number;
  totalCustomers: number;
  lowStockProducts: DashboardLowStockProduct[];
  pendingDeliveries: DashboardPendingDelivery[];
  baseline: TreasuryBaseline | null;
  /** "cash-flow": la caja sale del módulo Flujo de caja (Alumo). */
  cashSource?: "treasury" | "cash-flow";
  cash: DashboardCash | null;
}

export interface UpdateTreasuryBaselineRequest {
  businessLineId: string;
  openingCash: number;
  openingCard: number;
  deltaSince: string;
}

export interface StockMovement {
  id: string;
  productId: string;
  quantity: number;
  type: StockMovementType;
  reason?: string | null;
  createdAt: string;
  updatedAt: string;
  locationId?: string | null;
  fromLocationId?: string | null;
  toLocationId?: string | null;
  product?: Product;
  location?: { id: string; name: string } | null;
  fromLocation?: { id: string; name: string } | null;
  toLocation?: { id: string; name: string } | null;
}

export interface RecipeItem {
  id: string;
  productId: string;
  ingredientId: string;
  quantity: number;
  createdAt: string;
  updatedAt: string;
  product?: Product;
  ingredient?: Product;
}

// --- Motor de costeo Alumo (ingredientes, recetas, parámetros operativos) ---

export type IngredientEstado = "ACTIVO" | "SIN_PRECIO" | "SIN_USO" | "SIN_PRECIO_SIN_USO";

export interface IngredientProfileRow {
  productId: string;
  name: string;
  unit: ProductUnit;
  categoryId: string | null;
  categoryName: string | null;
  deactivationDate: string | null;
  unitCost: number | null;
  purchaseQuantity: number | null;
  purchasePrice: number | null;
  supplier: string | null;
  notes: string | null;
  estado: IngredientEstado;
}

export interface UpsertIngredientProfileRequest {
  purchaseQuantity?: number;
  /** `undefined` no toca el precio existente; `null` lo borra. */
  purchasePrice?: number | null;
  supplier?: string;
  notes?: string;
}

export enum RecipeType {
  PREPARACION_BASE = "PREPARACION_BASE",
  PRODUCTO_FINAL = "PRODUCTO_FINAL",
}

export interface RecipeCostProfile {
  id: string;
  productId: string;
  recipeType: RecipeType;
  saleUnitLabel: string;
  unitsPerPack: number | null;
  packName: string | null;
  mainIngredientId: string | null;
  mainIngredientQty: number | null;
  cookingLossPct: number;
  kgPerSaleUnit: number | null;
  yieldManual: number | null;
  wastePct: number;
  laborHoursPerBatch: number;
  marginRetailPct: number | null;
  marginWholesalePct: number | null;
  marginCateringPct: number | null;
  active: boolean;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  product?: Product;
  mainIngredient?: { id: string; name: string; unit: ProductUnit } | null;
  costPerUnit?: number;
  alerts?: string[];
}

export interface CreateRecipeCostProfileRequest {
  productId: string;
  recipeType: RecipeType;
  saleUnitLabel: string;
  unitsPerPack?: number;
  packName?: string;
  mainIngredientId?: string;
  mainIngredientQty?: number;
  cookingLossPct?: number;
  kgPerSaleUnit?: number;
  yieldManual?: number;
  wastePct?: number;
  laborHoursPerBatch?: number;
  marginRetailPct?: number | null;
  marginWholesalePct?: number | null;
  marginCateringPct?: number | null;
  active?: boolean;
  notes?: string;
}

export type UpdateRecipeCostProfileRequest = Partial<Omit<CreateRecipeCostProfileRequest, "productId">>;

export interface RecipeCosting {
  productId: string;
  name: string;
  materialCost: number;
  costWithWaste: number;
  laborCost: number;
  overheadCost: number;
  costPerUnit: number;
  rindeCalculado: number | null;
  rindeUsado: number;
  perBatch: {
    materialCost: number;
    costWithWaste: number;
    laborCost: number;
    overheadCost: number;
    totalCost: number;
  };
  alerts: string[];
}

export interface RecipeChannelPricing {
  channel: PriceType;
  marginPct: number | null;
  commissionPct: number;
  calculatedPrice: number | null;
  overridePrice: number | null;
  finalPrice: number | null;
}

export interface RecipePricing {
  productId: string;
  costPerUnit: number;
  channels: RecipeChannelPricing[];
}

export interface OperationalPartner {
  id: string;
  parametersId: string;
  name: string;
  monthlySalary: number;
  active: boolean;
}

export interface CreatePartnerRequest {
  businessLineId: string;
  name: string;
  monthlySalary: number;
  active?: boolean;
}

export interface UpdatePartnerRequest {
  name?: string;
  monthlySalary?: number;
  active?: boolean;
}

export interface FixedCostItem {
  id: string;
  parametersId: string;
  concept: string;
  monthlyCost: number;
  active: boolean;
  notes: string | null;
}

export interface CreateFixedCostItemRequest {
  businessLineId: string;
  concept: string;
  monthlyCost: number;
  active?: boolean;
  notes?: string;
}

export interface UpdateFixedCostItemRequest {
  concept?: string;
  monthlyCost?: number;
  active?: boolean;
  notes?: string;
}

export interface ChannelCommission {
  id: string;
  parametersId: string;
  channel: string;
  commissionPct: number;
  notes: string | null;
}

export interface UpsertChannelCommissionRequest {
  businessLineId: string;
  channel: PriceType;
  commissionPct: number;
  notes?: string;
}

export interface OperationalRates {
  capacityHoursPerMonth: number;
  totalActiveSalaries: number;
  totalActiveFixedCosts: number;
  laborRatePerHour: number;
  fixedCostRatePerHour: number;
  totalOperativeRatePerHour: number;
  monthlyStructureTotal: number;
}

export interface OperationalParameters {
  businessLineId: string;
  workDaysPerMonth: number;
  hoursPerShift: number;
  capacityHoursPerMonth: number;
  notes: string | null;
  updatedAt: string;
  partners: OperationalPartner[];
  fixedCosts: FixedCostItem[];
  channelCommissions: ChannelCommission[];
  rates: OperationalRates;
}

export interface UpsertOperationalParametersRequest {
  businessLineId: string;
  workDaysPerMonth?: number;
  hoursPerShift?: number;
  capacityHoursPerMonth?: number;
  notes?: string;
}

// --- Plan de Producción Mensual ---

export interface ProductionPlanLine {
  id: string;
  planId: string;
  productId: string;
  batchesPerMonth: number;
  product?: { id: string; name: string };
}

export interface ProductionPlan {
  id: string;
  businessLineId: string;
  month: string;
  notes: string | null;
  lines: ProductionPlanLine[];
}

export interface UpsertProductionPlanLineRequest {
  businessLineId: string;
  month: string;
  batchesPerMonth: number;
}

export interface ProductionPlanSummaryLine {
  productId: string;
  productName: string;
  recipeType: RecipeType | null;
  batchesPerMonth: number;
  horasHombreTotales: number;
  unidadesProducidas: number;
  materiaPrimaPropia: number;
  ingresoEstimado: number;
  margenContribucion: number;
}

export interface ProductionPlanSummary {
  businessLineId: string;
  month: string;
  lines: ProductionPlanSummaryLine[];
  horasHombreDelPlan: number;
  capacidadHorasMes: number;
  pctCapacidadUsada: number;
  estructuraMensual: number;
  estructuraAbsorbida: number;
  estructuraNoRecuperada: number;
  ingresoEstimadoTotal: number;
  margenContribucionTotal: number;
  margenContribucionPct: number;
  ingresoNecesarioEquilibrio: number | null;
  resultadoEstimado: number;
}

// --- Presupuestos (cotizador) ---
// Mismo cálculo que la hoja "Presupuestos" del Excel "ALUMO | Sistema de costos": el servidor es la única fuente de cuentas.

export type QuoteExtraKind =
  | "TRANSPORTE"
  | "SALSAS"
  | "TABLA_REGALO"
  | "PERSONAL"
  | "HORAS_EXTRA"
  | "HORAS_EQUIPO"
  | "OTROS";

export type QuoteLineWarning =
  | "NO_VENDE_CANAL"
  | "FALTA_CANTIDAD"
  | "SIN_COSTO"
  | "PRECIO_DEBAJO_COSTO"
  | "GANANCIA_BAJA"
  | "OK";

export type QuoteStatus = "" | "PIERDE" | "BAJA" | "OK";

export interface QuoteItem {
  id: string;
  quoteId: string;
  productId: string;
  channel: PriceType;
  quantity: number;
  /** Precio unitario que se cobra (guardado). */
  unitPrice: number;
  /** Precio manual cargado; sin valor = salió del precio de carta del canal. */
  manualPrice?: number | null;
  unitCost?: number;
  commissionPct?: number;
  docLabel?: string | null;
  docDetail?: string | null;
  docOptions?: string[];
  product?: { id: string; name: string; unit: ProductUnit };
}

export interface QuoteExtra {
  id: string;
  section: "AGREGADO" | "PACKAGING";
  kind: string;
  concept: string;
  quantity: number;
  unit: string;
  unitCost: number;
  unitPrice: number;
  manualPrice: number | null;
  ruleId: string | null;
}

export interface QuoteCalcLine {
  productId: string;
  name: string;
  unit: string | null;
  channel: PriceType;
  quantity: number;
  unitPrice: number | null;
  unitCost: number | null;
  commissionPct: number;
  subtotal: number;
  costTotal: number;
  marginPct: number | null;
  warning: QuoteLineWarning;
  warningText: string;
}

export interface QuoteCalcExtra {
  section: "AGREGADO" | "PACKAGING";
  kind: string;
  concept: string;
  quantity: number;
  unit: string;
  unitCost: number;
  unitPrice: number;
  ruleId?: string | null;
  subtotal: number;
  costTotal: number;
}

export interface QuotePackagingMeta {
  ruleId: string;
  name: string;
  autoQuantity: number | null;
  manualQuantity: number | null;
  missingCost: boolean;
}

export interface QuoteTotals {
  subtotalProductos: number;
  subtotalAgregados: number;
  subtotalPackaging: number;
  subtotalAgregadosYPackaging: number;
  totalAntesDescuento: number;
  descuentoAplicado: number;
  /** Total calculado por el sistema (antes de un eventual precio final acordado). */
  calculatedTotal: number;
  finalPriceOverride: number;
  total: number;
  pricePerPerson: number | null;
  costProductos: number;
  costAgregadosYPackaging: number;
  comisiones: number;
  costoTotal: number;
  ganancia: number;
  gananciaPct: number;
  /** false = falta el costo de algún producto: no mostrar la ganancia. */
  costComplete: boolean;
  status: QuoteStatus;
  statusText: string;
}

export interface QuoteBreakdown {
  lines: QuoteCalcLine[];
  agregados: QuoteCalcExtra[];
  packaging: QuoteCalcExtra[];
  packagingMeta: QuotePackagingMeta[];
}

export interface QuoteControlRow {
  key: "meat" | "empanadas" | "figazzas" | "sauces";
  label: string;
  unit: string;
  suggested: number;
  quoted: number;
  difference: number;
}

export interface QuoteControl {
  tier: { upToPeople: number; profitPct: number };
  tierLabel: string;
  rows: QuoteControlRow[];
}

export interface Quote {
  id: string;
  businessLineId: string;
  customerId: string | null;
  clientName: string | null;
  eventDate: string | null;
  saleType: string | null;
  peopleCount: number | null;
  channel: PriceType;
  /** Recargo sobre el precio de carta, como fracción. */
  extraPct: number;
  /** Fracción; negativa = recargo. */
  discountPct: number;
  packagingManual?: Record<string, number>;
  docType?: string;
  menuName?: string | null;
  /** Precio final acordado: manda sobre el total calculado. */
  totalOverride?: number | null;
  validityDays?: number;
  depositPct?: number;
  infoLines?: string | null;
  createdAt: string;
  updatedAt: string;
  customer?: { id: string; name: string } | null;
  items: QuoteItem[];
  extras: QuoteExtra[];
  totals: QuoteTotals;
  breakdown: QuoteBreakdown;
  control?: QuoteControl | null;
}

export interface QuoteItemRequest {
  productId: string;
  channel: PriceType;
  quantity: number;
  /** Precio manual; vacío = precio de carta del canal + % extra. */
  manualPrice?: number;
  docLabel?: string;
  docDetail?: string;
  docOptions?: string[];
}

export interface QuoteExtraRequest {
  kind: QuoteExtraKind;
  concept?: string;
  quantity: number;
  unit?: string;
  unitCost?: number;
  manualPrice?: number;
}

export interface CreateQuoteRequest {
  businessLineId: string;
  customerId?: string;
  clientName?: string;
  eventDate?: string;
  saleType?: string;
  peopleCount?: number;
  channel?: PriceType;
  extraPct?: number;
  discountPct?: number;
  extras?: QuoteExtraRequest[];
  packagingManual?: Record<string, number>;
  docType?: string;
  menuName?: string;
  totalOverride?: number;
  validityDays?: number;
  depositPct?: number;
  infoLines?: string;
  items: QuoteItemRequest[];
}

export type UpdateQuoteRequest = Partial<Omit<CreateQuoteRequest, "businessLineId">>;

/** Resultado de calcular sin guardar. */
export interface QuotePreview extends QuoteBreakdown {
  totals: QuoteTotals;
  hourlyRate: number;
  control: QuoteControl | null;
}

export type QuotePackagingDriver = "SANDWICHES" | "EMPANADAS" | "SAUCE_POTS" | "GIFT_BOARDS";

export interface QuoteProductMetric {
  productId: string;
  meatKg: number;
  figazzas: number;
  sauces: number;
  isSandwich: boolean;
  isEmpanada: boolean;
}

export interface QuotePackagingRule {
  id: string;
  name: string;
  unit: string;
  drivers: { driver: QuotePackagingDriver; perUnits: number }[];
  components: { productId?: string | null; label?: string | null; fixedCost?: number | null }[];
}

export interface QuoteReferenceTier {
  upToPeople: number;
  meatKg: number;
  empanadas: number;
  figazzas: number;
  sauces: number;
  profitPct: number;
}

export interface QuoteSettings {
  businessLineId: string;
  productMetrics: QuoteProductMetric[];
  packagingRules: QuotePackagingRule[];
  tiers: QuoteReferenceTier[];
  configured: boolean;
}

export interface OrderItem {
  id: string;
  orderId: string;
  productId: string;
  quantity: number;
  price: number | null;
  originalQuantity?: number | null;
  createdAt: string;
  updatedAt: string;
  product?: Product;
}

export interface OrderPayment {
  id: string;
  orderId: string;
  amount: number;
  method: PaymentMethod;
  createdAt: string;
  updatedAt: string;
}

export interface Order {
  id: string;
  customerId?: string | null;
  userId?: string | null;
  deliveryDate?: string | null;
  deliveredAt?: string | null;
  cancelledAt?: string | null;
  total: number;
  totalPrice: number;
  paidAmount: number;
  remainingAmount: number;
  paymentStatus: OrderPaymentStatus;
  isDelivered: boolean;
  isConsignment?: boolean;
  /** Consignación: hay unidades sin precio fijado que siguen en consignación. */
  hasPendingConsignmentUnits?: boolean;
  /** Consignación: total de unidades sin cobrar todavía. */
  pendingConsignmentUnits?: number;
  /** Observaciones del pedido (opcional). */
  comment?: string | null;
  /** Lista de precios usada al crear el pedido (órdenes anteriores a este campo: ausente). */
  priceListType?: string | null;
  createdAt: string;
  updatedAt: string;
  fulfillmentLocationId?: string | null;
  customer?: Customer | null;
  user?: User | null;
  fulfillmentLocation?: { id: string; name: string } | null;
  orderItems?: OrderItem[];
  payments?: OrderPayment[];
}

// API Request/Response types
export interface CreateCategoryRequest {
  businessLineId: string;
  name: string;
}

export interface UpdateCategoryRequest {
  name?: string;
}

export interface CreateProductRequest {
  businessLineId: string;
  name: string;
  unit?: ProductUnit;
  description?: string;
  categoryId?: string;
  sku?: string;
  barcode?: string;
  stock?: number;
  deactivationDate?: string;
}

export interface UpdateProductRequest {
  name?: string;
  unit?: ProductUnit;
  description?: string;
  categoryId?: string;
  sku?: string;
  barcode?: string;
  stock?: number;
  /** `null` reactiva el producto (quita la fecha de desactivación). */
  deactivationDate?: string | null;
}

export interface CreateUserRequest {
  name: string;
  email: string;
}

export interface UpdateUserRequest {
  name?: string;
  email?: string;
}

export interface CreateCustomerRequest {
  name: string;
}

export interface UpdateCustomerRequest {
  name?: string;
}

export interface CreateCustomerProfileRequest {
  customerId: string;
  contactName?: string;
  phone?: string;
  email?: string;
  customerType?: string;
  status?: string;
  source?: string;
  responsibleId?: string;
  generalNotes?: string;
  nextFollowUpAt?: string;
}

export interface UpdateCustomerProfileRequest {
  customerId?: string;
  contactName?: string;
  phone?: string;
  email?: string;
  customerType?: string;
  status?: string;
  source?: string;
  responsibleId?: string;
  generalNotes?: string;
  nextFollowUpAt?: string;
}

export interface CreateCustomerInteractionRequest {
  profileId: string;
  channel?: InteractionChannel;
  date?: string;
  notes?: string;
  nextStep?: string;
}

export interface UpdateCustomerInteractionRequest {
  channel?: InteractionChannel;
  date?: string;
  notes?: string;
  nextStep?: string;
}

export interface CreateCrmCustomerRequest {
  name: string;
  contactName?: string;
  phone?: string;
  email?: string;
  customerType?: string;
  status?: string;
  source?: string;
  responsibleId?: string;
  generalNotes?: string;
  nextFollowUpAt?: string;
}

export interface UpdateCustomerOpportunityRequest {
  stage?: string;
  estimatedValue?: number;
  expectedClosingDate?: string;
  notes?: string;
}

export interface CrmDashboardResponse {
  profileCount: number;
  interactionCount: number;
  opportunityCount: number;
  byStatus: { status: string | null; count: number }[];
  byChannel: { channel: string | null; count: number }[];
}

export interface CreatePriceRequest {
  productId: string;
  value: number;
  description?: string;
}

export interface UpdatePriceRequest {
  value?: number;
  description?: string;
}

/** Archiva el precio actual y crea uno nuevo (misma lista/description). */
export interface ReplacePriceRequest {
  value: number;
}

export interface BulkReplacePriceRequest {
  priceIds: string[];
  value: number;
}

export interface BulkReplacePriceResponse {
  count: number;
  prices: Price[];
}

export interface CreateCostRequest {
  productId: string;
  value: number;
}

export interface CreateExpenseRequest {
  businessLineId: string;
  description?: string;
  cashAmount?: number;
  cardAmount?: number;
  /** YYYY-MM-DD; si falta, es hoy. */
  date?: string;
}

export interface UpdateCostRequest {
  value?: number;
}

/** Reemplaza un costo activo: archiva el registro anterior y crea uno nuevo para el mismo producto. */
export interface ReplaceCostRequest {
  value: number;
}

/** Archiva los costos seleccionados y aplica el mismo valor nuevo por producto. */
export interface BulkReplaceCostRequest {
  costIds: string[];
  value: number;
}

export interface BulkReplaceCostResponse {
  count: number;
  costs: Cost[];
}

export interface CreateStockMovementRequest {
  productId: string;
  quantity: number;
  type: StockMovementType;
  reason?: string;
  locationId?: string;
  fromLocationId?: string;
  toLocationId?: string;
  /** YYYY-MM-DD; si falta, es hoy. */
  date?: string;
}

export interface CreateStockLocationRequest {
  name: string;
  isDefault?: boolean;
  businessLineId?: string;
}

export interface UpdateStockLocationRequest {
  name?: string;
  isDefault?: boolean;
  businessLineId?: string | null;
}

export interface TransferAllStockRequest {
  toLocationId: string;
}

export interface TransferAllStockResult {
  fromLocationId: string;
  toLocationId: string;
  movementsCreated: number;
  message?: string;
}

export interface CreateRecipeItemRequest {
  productId: string;
  ingredientId: string;
  quantity: number;
}

export interface UpdateRecipeItemRequest {
  quantity?: number;
}

export interface CreateOrderItemRequest {
  productId: string;
  quantity: number;
  price?: number;
}

export interface CreateOrderPaymentRequest {
  amount: number;
  method: PaymentMethod;
}

export interface UpdateOrderPaymentRequest {
  method: PaymentMethod;
}

export interface CreateOrderRequest {
  customerId?: string;
  userId?: string;
  deliveryDate?: string;
  fulfillmentLocationId?: string;
  total: number;
  /** Si se envía, el API valida precios con la promo por umbral (combos regalo). */
  priceListType?: PriceType;
  /** Comentario u observaciones del pedido (opcional). */
  comment?: string;
  isConsignment?: boolean;
  /** Precio acordado: el API solo exige que las líneas sumen el total (no que coincidan con la lista). */
  customPricing?: boolean;
  items: CreateOrderItemRequest[];
}

export interface SetConsignmentPricesRequest {
  items: {
    orderItemId: string;
    price: number;
    quantitySold?: number;
    unsoldDisposition?: "RETURN_TO_STOCK" | "KEEP_ON_CONSIGNMENT";
  }[];
}

export interface ReturnConsignmentRequest {
  items: { orderItemId: string; quantity: number }[];
}

export interface UpdateOrderRequest {
  customerId?: string | null;
  userId?: string | null;
  deliveryDate?: string;
  deliveredAt?: string | null;
  fulfillmentLocationId?: string;
  /** Si se envían, deben ir juntos con total; reemplaza líneas y ajusta stock. */
  total?: number;
  priceListType?: PriceType;
  comment?: string;
  /** Precio acordado: el API solo exige que las líneas sumen el total. */
  customPricing?: boolean;
  items?: CreateOrderItemRequest[];
}

/** Fila API `GET /notifications` (campo `id` = NotificationRecipient para marcar leído). */
export interface UserNotificationRow {
  id: string;
  readAt: string | null;
  notificationId: string;
  eventType: string;
  message: string;
  entityType: string;
  entityId: string;
  createdAt: string;
}

export interface NotificationsListResponse extends PaginatedResponse<UserNotificationRow> {
  unreadCount: number;
}

// Context types for line selection
export interface LineContext {
  selectedLine: BusinessLine | null;
  selectedLineId: string | null;
  setSelectedLine: (line: BusinessLine | null) => void;
}

// ── Flujo de caja ──────────────────────────────────────────────────────────

export type CashMovementType = "INCOME" | "EXPENSE";
export type CashClassification = "OPERATING" | "INVESTMENT" | "FINANCING";
export type CashMovementStatus = "SETTLED" | "PENDING";

export interface CashMovement {
  id: string;
  businessLineId: string;
  /** YYYY-MM-DD */
  date: string;
  type: CashMovementType;
  category: string;
  classification: CashClassification;
  description: string;
  counterparty: string | null;
  amount: number;
  paymentMethod: string | null;
  status: CashMovementStatus;
  payer: string;
  reimbursementStatus: string | null;
  notes: string | null;
  needsReview: boolean;
  hasReceipt: boolean;
  /** Solo al crear un gasto con productos de stock: lo que sumó al stock. */
  stockAdded?: {
    productId: string;
    name: string;
    unit: string;
    quantity: number;
    stock: number;
    cost?: { from: number | null; to: number } | null;
    costNote?: string;
  }[];
}

export interface CashMovementsResponse extends PaginatedResponse<CashMovement> {
  totals: { income: number; expense: number };
}

export interface CashFlowConfig {
  categories: { name: string; type: CashMovementType; classification: CashClassification }[];
  paymentMethods: string[];
  payers: string[];
  reimbursementStatuses: string[];
  defaultPayer: string;
}

export interface CashMovementInput {
  date: string;
  type: CashMovementType;
  category: string;
  description: string;
  counterparty?: string;
  amount: number;
  paymentMethod?: string;
  status?: CashMovementStatus;
  payer?: string;
  reimbursementStatus?: string;
  notes?: string;
  needsReview?: boolean;
  /** Productos de stock que entran con esta compra (solo al crear un gasto). */
  stockItems?: { productId: string; quantity: number; amount?: number }[];
  /** Actualizar el costo de los productos con el precio de la compra (por defecto sí). */
  updateCosts?: boolean;
}

/** Movimiento de un socio que entra (o debería entrar) en su saldo con Alumo. */
export interface PartnerDebtItem {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  type: CashMovementType;
  description: string;
  counterparty: string | null;
  amount: number;
  paymentMethod: string | null;
  notes: string | null;
  reimbursementStatus: string | null;
}

/** Orden sin pagar de un socio como cliente (solo la parte de la línea de negocio abierta). */
export interface PartnerUnpaidOrder {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  total: number;
  remaining: number;
  delivered: boolean;
}

export interface PartnerDebt {
  partner: string;
  paidExpenses: number;
  collectedIncome: number;
  /** Lo que el socio le debe a Alumo por órdenes sin pagar. */
  unpaidOrdersTotal: number;
  unpaidOrders: PartnerUnpaidOrder[];
  /** Gastos que pagó − cobros que tiene − órdenes sin pagar: positivo, Alumo le debe; negativo, el socio le debe a Alumo. */
  owed: number;
  /** Movimientos con reembolso "Pendiente" o "No": lo que compone el saldo. */
  openItems: PartnerDebtItem[];
  /** Movimientos sin estado de reembolso: no cuentan en el saldo hasta que se les asigne uno. */
  unratedItems: PartnerDebtItem[];
}

export interface CashSnapshot {
  cash: number;
  wallet: number;
  total: number;
  asOf: string;
}

export interface CashSummary {
  period: { year: number; month: number };
  monthlyYear: number;
  income: number;
  operatingExpense: number;
  investmentExpense: number;
  financingExpense: number;
  operatingResult: number;
  operatingMarginPct: number | null;
  totalResult: number;
  incomeByCategory: { category: string; classification: CashClassification; amount: number }[];
  expenseByCategory: { category: string; classification: CashClassification; amount: number }[];
  monthly: {
    month: number;
    label: string;
    income: number;
    operatingExpense: number;
    investmentExpense: number;
    financingExpense: number;
    operatingResult: number;
    totalResult: number;
  }[];
  snapshot: CashSnapshot | null;
  partnerDebts: PartnerDebt[];
  partnerDebtTotal: number;
  availableCash: number;
  pendingReceivable: number;
  pendingPayable: number;
  /** Capital parado: stock actual valuado al costo activo. */
  inventoryValue: number;
  inventory: {
    productId: string;
    name: string;
    unit: string;
    quantity: number;
    unitCost: number | null;
    value: number;
  }[];
  reviewCount: number;
}

export interface PriceListSlot {
  id: string;
  productId: string;
  /** Posición y tamaño como fracción de la imagen (0-1). */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Color con el que se tapa el precio viejo. */
  coverColor: string;
  /** "blend" reconstruye el fondo interpolando los bordes; "flat" usa coverColor liso. */
  coverMode?: "flat" | "blend";
  textColor: string;
  align: "left" | "center" | "right";
  fontScale: number;
}

export interface PriceListTemplate {
  id: string;
  businessLineId: string;
  name: string;
  imageWidth: number;
  imageHeight: number;
  /** Lista fija de la imagen; null = se elige cada vez. */
  priceList: "mayorista" | "minorista" | "fabrica" | "catering" | null;
  slots: PriceListSlot[];
  createdAt: string;
  updatedAt: string;
}

export interface ProductionTemplateItem {
  productId: string;
  name: string;
  unit: ProductUnit;
  stock: number;
  /** Cantidad de este insumo por 1 unidad producida (según la receta). */
  perUnit: number;
}

export interface ProductionTemplate {
  /** Insumo base a partir del cual se calcula la receta (ej. relleno → base de bondiola), si aplica. */
  driverIngredientId?: string | null;
  id: string;
  name: string;
  unit: ProductUnit;
  stock: number;
  isCooking: boolean;
  mainIngredientId: string | null;
  cookingLossPct: number;
  items: ProductionTemplateItem[];
}

export interface CreateProductionRequest {
  productId: string;
  quantity: number;
  inputs: { productId: string; quantity: number }[];
  locationId?: string;
  date?: string;
  notes?: string;
}
