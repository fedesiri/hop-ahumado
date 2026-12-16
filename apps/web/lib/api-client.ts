import { getAuthHeaders } from "@/lib/auth-fetch";
import type { PriceType } from "@/lib/order-calculator/price-types";
import type {
  CashFlowConfig,
  CashMovement,
  CashMovementInput,
  CashMovementsResponse,
  CashSnapshot,
  CashSummary,
  BusinessLineEntity,
  Category,
  DashboardResponse,
  Cost,
  CreateCategoryRequest,
  CreateCostRequest,
  CreateCrmCustomerRequest,
  CreateCustomerInteractionRequest,
  CreateCustomerProfileRequest,
  CreateCustomerRequest,
  CreateExpenseRequest,
  CreateFixedCostItemRequest,
  CreateOrderPaymentRequest,
  CreateOrderRequest,
  CreatePartnerRequest,
  CreatePriceRequest,
  CreateProductRequest,
  CreateQuoteRequest,
  CreateRecipeCostProfileRequest,
  CreateRecipeItemRequest,
  CreateStockLocationRequest,
  CreateStockMovementRequest,
  CreateProductionRequest,
  ProductionTemplate,
  CreateUserRequest,
  CrmCustomerListItem,
  CrmDashboardResponse,
  Customer,
  CustomerInteraction,
  CustomerOpportunity,
  CustomerProfile,
  DistributorSuggestedOrderResponse,
  Expense,
  HealthResponse,
  IngredientProfileRow,
  NotificationsListResponse,
  OperationalParameters,
  Order,
  BulkReplacePriceRequest,
  BulkReplacePriceResponse,
  PaginatedResponse,
  PriceListSlot,
  PriceListTemplate,
  Price,
  Product,
  ProductionPlan,
  ProductionPlanSummary,
  Quote,
  QuotePreview,
  QuoteSettings,
  RecipeCosting,
  RecipeCostProfile,
  RecipeItem,
  RecipePricing,
  BulkReplaceCostRequest,
  BulkReplaceCostResponse,
  ReplaceCostRequest,
  ReplacePriceRequest,
  StockBalanceRow,
  StockLocation,
  StockMovement,
  StockValuationResponse,
  TransferAllStockRequest,
  TransferAllStockResult,
  TreasuryBaseline,
  UpdateCategoryRequest,
  UpdateCostRequest,
  UpdateCustomerInteractionRequest,
  UpdateCustomerOpportunityRequest,
  UpdateCustomerProfileRequest,
  UpdateCustomerRequest,
  UpdateFixedCostItemRequest,
  UpdateOrderPaymentRequest,
  UpdateOrderRequest,
  UpdatePartnerRequest,
  UpdatePriceRequest,
  UpdateProductRequest,
  UpdateRecipeCostProfileRequest,
  UpdateQuoteRequest,
  UpdateRecipeItemRequest,
  UpdateStockLocationRequest,
  UpdateTreasuryBaselineRequest,
  UpdateUserRequest,
  UpsertChannelCommissionRequest,
  UpsertIngredientProfileRequest,
  UpsertOperationalParametersRequest,
  UpsertProductionPlanLineRequest,
  User,
  SetConsignmentPricesRequest,
  ReturnConsignmentRequest,
} from "./types";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

export class ApiClient {
  private baseUrl: string;

  constructor(baseUrl: string = API_URL) {
    this.baseUrl = baseUrl;
  }

  private async request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
    const url = `${this.baseUrl}${endpoint}`;
    const headers = await getAuthHeaders(options.headers);

    const response = await fetch(url, { ...options, headers });

    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(error.message || `API Error: ${response.status}`);
    }

    // Los DELETE devuelven cuerpo vacío: no se puede parsear como JSON.
    const text = await response.text();
    return (text ? JSON.parse(text) : undefined) as T;
  }

  private buildParams(params?: Record<string, any>): string {
    if (!params) return "";
    const searchParams = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null) {
        searchParams.append(key, String(value));
      }
    });
    const query = searchParams.toString();
    return query ? `?${query}` : "";
  }

  // Health
  async checkHealth(): Promise<HealthResponse> {
    return this.request<HealthResponse>("/health");
  }

  // Dashboard
  async getDashboard(businessLineId?: string, localMidnight?: string): Promise<DashboardResponse> {
    return this.request<DashboardResponse>(`/dashboard${this.buildParams({ businessLineId, localMidnight })}`);
  }

  // Business Lines
  async getBusinessLines(): Promise<BusinessLineEntity[]> {
    return this.request("/business-lines");
  }

  // Categories
  async getCategories(page = 1, limit = 10, businessLineId?: string): Promise<PaginatedResponse<Category>> {
    return this.request(`/categories${this.buildParams({ page, limit, businessLineId })}`);
  }

  async getCategory(id: string): Promise<Category> {
    return this.request(`/categories/${id}`);
  }

  async createCategory(data: CreateCategoryRequest): Promise<Category> {
    return this.request("/categories", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async updateCategory(id: string, data: UpdateCategoryRequest): Promise<Category> {
    return this.request(`/categories/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    });
  }

  async deleteCategory(id: string): Promise<void> {
    return this.request(`/categories/${id}`, { method: "DELETE" });
  }

  // Products
  async getProducts(
    page = 1,
    limit = 10,
    includeDeactivated = false,
    search?: string,
    categoryId?: string,
    businessLineId?: string,
    excludeIngredients = false,
  ): Promise<PaginatedResponse<Product>> {
    return this.request(
      `/products${this.buildParams({
        page,
        limit,
        includeDeactivated: includeDeactivated ? "true" : undefined,
        search,
        categoryId,
        businessLineId,
        excludeIngredients: excludeIngredients ? "true" : undefined,
      })}`,
    );
  }

  async getProduct(id: string): Promise<Product> {
    return this.request(`/products/${id}`);
  }

  async createProduct(data: CreateProductRequest): Promise<Product> {
    return this.request("/products", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async updateProduct(id: string, data: UpdateProductRequest): Promise<Product> {
    return this.request(`/products/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    });
  }

  async deleteProduct(id: string): Promise<void> {
    return this.request(`/products/${id}`, { method: "DELETE" });
  }

  // Users
  async getUsers(page = 1, limit = 10): Promise<PaginatedResponse<User>> {
    return this.request(`/users${this.buildParams({ page, limit })}`);
  }

  async getUser(id: string): Promise<User> {
    return this.request(`/users/${id}`);
  }

  async createUser(data: CreateUserRequest): Promise<User> {
    return this.request("/users", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async updateUser(id: string, data: UpdateUserRequest): Promise<User> {
    return this.request(`/users/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    });
  }

  async deleteUser(id: string): Promise<void> {
    return this.request(`/users/${id}`, { method: "DELETE" });
  }

  // Customers
  async getCustomers(page = 1, limit = 10, search?: string): Promise<PaginatedResponse<Customer>> {
    const q = search?.trim();
    return this.request(`/customers${this.buildParams({ page, limit, search: q || undefined })}`);
  }

  async getCustomer(id: string): Promise<Customer> {
    return this.request(`/customers/${id}`);
  }

  async createCustomer(data: CreateCustomerRequest): Promise<Customer> {
    return this.request("/customers", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async updateCustomer(id: string, data: UpdateCustomerRequest): Promise<Customer> {
    return this.request(`/customers/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    });
  }

  async deleteCustomer(id: string): Promise<void> {
    return this.request(`/customers/${id}`, { method: "DELETE" });
  }

  // Customer Profiles
  async getCustomerProfiles(page = 1, limit = 10): Promise<PaginatedResponse<CustomerProfile>> {
    return this.request(`/customer-profiles${this.buildParams({ page, limit })}`);
  }

  async getCustomerProfile(id: string): Promise<CustomerProfile> {
    return this.request(`/customer-profiles/${id}`);
  }

  async createCustomerProfile(data: CreateCustomerProfileRequest): Promise<CustomerProfile> {
    return this.request("/customer-profiles", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async updateCustomerProfile(id: string, data: UpdateCustomerProfileRequest): Promise<CustomerProfile> {
    return this.request(`/customer-profiles/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    });
  }

  async deleteCustomerProfile(id: string): Promise<void> {
    return this.request(`/customer-profiles/${id}`, { method: "DELETE" });
  }

  // Customer Interactions
  async getCustomerInteractions(
    page = 1,
    limit = 10,
    profileId?: string,
  ): Promise<PaginatedResponse<CustomerInteraction>> {
    return this.request(`/customer-interactions${this.buildParams({ page, limit, profileId })}`);
  }

  async getCustomerInteraction(id: string): Promise<CustomerInteraction> {
    return this.request(`/customer-interactions/${id}`);
  }

  async createCustomerInteraction(data: CreateCustomerInteractionRequest): Promise<CustomerInteraction> {
    return this.request("/customer-interactions", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async updateCustomerInteraction(id: string, data: UpdateCustomerInteractionRequest): Promise<CustomerInteraction> {
    return this.request(`/customer-interactions/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    });
  }

  async deleteCustomerInteraction(id: string): Promise<void> {
    return this.request(`/customer-interactions/${id}`, { method: "DELETE" });
  }

  // CRM
  async listCrmCustomers(
    page = 1,
    limit = 10,
    search?: string,
    status?: string,
    source?: string,
    customerType?: string,
    responsibleId?: string,
    responsibleSearch?: string,
    lapsedWholesale?: boolean,
    businessLineId?: string,
  ): Promise<PaginatedResponse<CrmCustomerListItem>> {
    return this.request(
      `/crm/customers${this.buildParams({
        page,
        limit,
        search,
        status,
        source,
        customerType,
        responsibleId,
        responsibleSearch,
        lapsedWholesale: lapsedWholesale || undefined,
        businessLineId,
      })}`,
    );
  }

  async getCrmCustomerDetail(profileId: string, businessLineId?: string): Promise<
    CustomerProfile & {
      customer: Customer;
      responsible?: User | null;
      interactions: CustomerInteraction[];
      opportunity?: CustomerOpportunity | null;
      lastContactAt: string | null;
      lastOrderDeliveryAt: string | null;
      lastInteractionAt: string | null;
      daysSinceLastContact: number | null;
    }
  > {
    return this.request(`/crm/customers/${profileId}${this.buildParams({ businessLineId })}`);
  }

  async createCrmCustomer(data: CreateCrmCustomerRequest): Promise<{
    customer: Customer;
    profile: CustomerProfile;
  }> {
    return this.request("/crm/customers", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async updateCrmCustomerProfile(profileId: string, data: UpdateCustomerProfileRequest): Promise<CustomerProfile> {
    return this.request(`/crm/customers/${profileId}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    });
  }

  async getCrmCustomerInteractions(
    profileId: string,
    page = 1,
    limit = 10,
  ): Promise<PaginatedResponse<CustomerInteraction>> {
    return this.request(`/crm/customers/${profileId}/interactions${this.buildParams({ page, limit })}`);
  }

  async createCrmCustomerInteraction(
    profileId: string,
    data: Omit<CreateCustomerInteractionRequest, "profileId">,
  ): Promise<CustomerInteraction> {
    return this.request(`/crm/customers/${profileId}/interactions`, {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async getCrmCustomerOpportunity(profileId: string): Promise<CustomerOpportunity | null> {
    return this.request(`/crm/customers/${profileId}/opportunity`);
  }

  async upsertCrmCustomerOpportunity(
    profileId: string,
    data: UpdateCustomerOpportunityRequest,
  ): Promise<CustomerOpportunity> {
    return this.request(`/crm/customers/${profileId}/opportunity`, {
      method: "PUT",
      body: JSON.stringify(data),
    });
  }

  async getCrmDashboard(businessLineId?: string): Promise<CrmDashboardResponse> {
    return this.request(`/crm/dashboard${this.buildParams({ businessLineId })}`);
  }

  // Prices
  async getPrices(
    page = 1,
    limit = 10,
    productId?: string,
    activeOnly = false,
    search?: string,
    listType?: PriceType,
    businessLineId?: string,
  ): Promise<PaginatedResponse<Price>> {
    return this.request(
      `/prices${this.buildParams({
        page,
        limit,
        productId,
        activeOnly: activeOnly ? "true" : undefined,
        search: search?.trim() ? search.trim() : undefined,
        listType,
        businessLineId,
      })}`,
    );
  }

  async getPrice(id: string): Promise<Price> {
    return this.request(`/prices/${id}`);
  }

  async createPrice(data: CreatePriceRequest): Promise<Price> {
    return this.request("/prices", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async updatePrice(id: string, data: UpdatePriceRequest): Promise<Price> {
    return this.request(`/prices/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    });
  }

  async replacePrice(id: string, data: ReplacePriceRequest): Promise<Price> {
    return this.request(`/prices/${id}/replace`, {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async bulkReplacePrices(data: BulkReplacePriceRequest): Promise<BulkReplacePriceResponse> {
    return this.request("/prices/bulk-replace", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async deletePrice(id: string): Promise<void> {
    return this.request(`/prices/${id}`, { method: "DELETE" });
  }

  // Costs
  async getCosts(
    page = 1,
    limit = 10,
    productId?: string,
    activeOnly = false,
    search?: string,
    businessLineId?: string,
  ): Promise<PaginatedResponse<Cost>> {
    return this.request(
      `/costs${this.buildParams({
        page,
        limit,
        productId,
        activeOnly: activeOnly ? "true" : undefined,
        search: search?.trim() ? search.trim() : undefined,
        businessLineId,
      })}`,
    );
  }

  async getCost(id: string): Promise<Cost> {
    return this.request(`/costs/${id}`);
  }

  async createCost(data: CreateCostRequest): Promise<Cost> {
    return this.request("/costs", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async updateCost(id: string, data: UpdateCostRequest): Promise<Cost> {
    return this.request(`/costs/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    });
  }

  /** Archiva el costo actual y crea uno nuevo para el mismo producto (historial preservado). */
  async replaceCost(id: string, data: ReplaceCostRequest): Promise<Cost> {
    return this.request(`/costs/${id}/replace`, {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  /** Mismo valor nuevo para varios productos: archiva cada costo seleccionado y crea uno activo por producto. */
  async bulkReplaceCosts(data: BulkReplaceCostRequest): Promise<BulkReplaceCostResponse> {
    return this.request("/costs/bulk-replace", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async deleteCost(id: string): Promise<void> {
    return this.request(`/costs/${id}`, { method: "DELETE" });
  }

  // Flujo de caja
  async getCashFlowConfig(): Promise<CashFlowConfig> {
    return this.request("/cash-flow/config");
  }

  async getCashFlowSummary(businessLineId: string, year = 0, month = 0): Promise<CashSummary> {
    return this.request(`/cash-flow/summary${this.buildParams({ businessLineId, year, month })}`);
  }

  async getCashMovements(params: {
    businessLineId: string;
    page?: number;
    limit?: number;
    from?: string;
    to?: string;
    type?: string;
    status?: string;
    category?: string;
    search?: string;
    needsReview?: boolean;
  }): Promise<CashMovementsResponse> {
    return this.request(`/cash-flow/movements${this.buildParams(params)}`);
  }

  async createCashMovement(businessLineId: string, data: CashMovementInput): Promise<CashMovement> {
    return this.request("/cash-flow/movements", {
      method: "POST",
      body: JSON.stringify({ businessLineId, ...data }),
    });
  }

  async updateCashMovement(id: string, data: Partial<CashMovementInput>): Promise<CashMovement> {
    return this.request(`/cash-flow/movements/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    });
  }

  async uploadCashReceipt(id: string, file: Blob): Promise<CashMovement> {
    const body = new FormData();
    body.append("file", file, "ticket.jpg");
    const headers = await getAuthHeaders(undefined, { json: false });
    const response = await fetch(`${this.baseUrl}/cash-flow/movements/${id}/receipt`, {
      method: "POST",
      headers,
      body,
    });
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(error.message || `API Error: ${response.status}`);
    }
    return response.json();
  }

  async getCashReceiptBlob(id: string): Promise<Blob> {
    const headers = await getAuthHeaders(undefined, { json: false });
    const response = await fetch(`${this.baseUrl}/cash-flow/movements/${id}/receipt`, { headers });
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(error.message || `API Error: ${response.status}`);
    }
    return response.blob();
  }

  async deleteCashReceipt(id: string): Promise<CashMovement> {
    return this.request(`/cash-flow/movements/${id}/receipt`, { method: "DELETE" });
  }

  // Plantillas de lista de precios (imagen + zonas de precio)
  async getPriceListTemplates(businessLineId: string): Promise<PriceListTemplate[]> {
    return this.request(`/price-list-templates${this.buildParams({ businessLineId })}`);
  }

  async createPriceListTemplate(input: {
    file: Blob;
    name: string;
    businessLineId: string;
    imageWidth: number;
    imageHeight: number;
    priceList?: PriceType | null;
  }): Promise<PriceListTemplate> {
    const body = new FormData();
    body.append("name", input.name);
    body.append("businessLineId", input.businessLineId);
    body.append("imageWidth", String(input.imageWidth));
    body.append("imageHeight", String(input.imageHeight));
    if (input.priceList) body.append("priceList", input.priceList);
    body.append("file", input.file, "lista.jpg");
    const headers = await getAuthHeaders(undefined, { json: false });
    const response = await fetch(`${this.baseUrl}/price-list-templates`, { method: "POST", headers, body });
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(error.message || `API Error: ${response.status}`);
    }
    return response.json();
  }

  async updatePriceListTemplate(
    id: string,
    data: { name?: string; slots?: PriceListSlot[]; priceList?: PriceType | null },
  ): Promise<PriceListTemplate> {
    return this.request(`/price-list-templates/${id}`, { method: "PATCH", body: JSON.stringify(data) });
  }

  async getPriceListTemplateImage(id: string): Promise<Blob> {
    const headers = await getAuthHeaders(undefined, { json: false });
    const response = await fetch(`${this.baseUrl}/price-list-templates/${id}/image`, { headers });
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(error.message || `API Error: ${response.status}`);
    }
    return response.blob();
  }

  async deletePriceListTemplate(id: string): Promise<{ id: string }> {
    return this.request(`/price-list-templates/${id}`, { method: "DELETE" });
  }

  async deleteCashMovement(id: string): Promise<void> {
    return this.request(`/cash-flow/movements/${id}`, { method: "DELETE" });
  }

  async saveCashSnapshot(businessLineId: string, data: { cash: number; wallet: number; asOf?: string }): Promise<CashSnapshot | null> {
    return this.request("/cash-flow/snapshot", {
      method: "PUT",
      body: JSON.stringify({ businessLineId, ...data }),
    });
  }

  // Expenses (egresos monetarios)
  async getExpenses(page = 1, limit = 10, businessLineId?: string): Promise<PaginatedResponse<Expense>> {
    return this.request(`/expenses${this.buildParams({ page, limit, businessLineId })}`);
  }

  async createExpense(data: CreateExpenseRequest): Promise<Expense[]> {
    return this.request("/expenses", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async deleteExpenseGroup(groupId: string): Promise<void> {
    return this.request(`/expenses/group/${groupId}`, { method: "DELETE" });
  }

  async getTreasuryBaseline(businessLineId: string): Promise<TreasuryBaseline> {
    return this.request<TreasuryBaseline>(`/treasury/baseline${this.buildParams({ businessLineId })}`);
  }

  async updateTreasuryBaseline(data: UpdateTreasuryBaselineRequest): Promise<TreasuryBaseline> {
    return this.request<TreasuryBaseline>("/treasury/baseline", {
      method: "PATCH",
      body: JSON.stringify(data),
    });
  }

  // Stock locations (ubicaciones de inventario)
  async getStockLocations(businessLineId?: string): Promise<StockLocation[]> {
    return this.request(`/stock-locations${this.buildParams({ businessLineId })}`);
  }

  async createStockLocation(data: CreateStockLocationRequest): Promise<StockLocation> {
    return this.request("/stock-locations", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async getStockBalancesAtLocation(locationId: string, businessLineId?: string): Promise<StockBalanceRow[]> {
    return this.request(`/stock-locations/${locationId}/balances${this.buildParams({ businessLineId })}`);
  }

  async updateStockLocation(id: string, data: UpdateStockLocationRequest): Promise<StockLocation> {
    return this.request(`/stock-locations/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    });
  }

  async deleteStockLocation(id: string): Promise<{ deleted: boolean; id: string }> {
    return this.request(`/stock-locations/${id}`, { method: "DELETE" });
  }

  async transferAllStockBetweenLocations(
    fromLocationId: string,
    data: TransferAllStockRequest,
  ): Promise<TransferAllStockResult> {
    return this.request(`/stock-locations/${fromLocationId}/transfer-all`, {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  // Stock Movements
  async getStockMovements(page = 1, limit = 10, productId?: string, businessLineId?: string, type?: string): Promise<PaginatedResponse<StockMovement>> {
    return this.request(`/stock-movements${this.buildParams({ page, limit, productId, businessLineId, type })}`);
  }

  async getDistributorSuggestedOrder(params?: {
    literTargetBoxes?: number;
    halfLiterTargetBoxes?: number;
    unitsPerBox?: number;
    categoryName?: string;
    mode?: "targets" | "sales";
    salesDays?: number;
    salesCoveragePct?: number;
  }): Promise<DistributorSuggestedOrderResponse> {
    return this.request<DistributorSuggestedOrderResponse>(
      `/distributor-suggested-order${this.buildParams({
        literTargetBoxes: params?.literTargetBoxes,
        halfLiterTargetBoxes: params?.halfLiterTargetBoxes,
        unitsPerBox: params?.unitsPerBox,
        categoryName: params?.categoryName,
        mode: params?.mode,
        salesDays: params?.salesDays,
        salesCoveragePct: params?.salesCoveragePct,
      })}`,
    );
  }

  async getStockValuation(businessLineId: string, asOf?: string): Promise<StockValuationResponse> {
    return this.request(`/stock-valuation${this.buildParams({ businessLineId, asOf })}`);
  }

  async getStockMovement(id: string): Promise<StockMovement> {
    return this.request(`/stock-movements/${id}`);
  }

  async createStockMovement(data: CreateStockMovementRequest): Promise<StockMovement> {
    return this.request("/stock-movements", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  /** Actualiza el costo de los productos con el precio pagado en una compra (importe / cantidad). */
  async applyPurchaseCosts(
    items: { productId: string; quantity: number; amount: number }[],
  ): Promise<
    Array<{ productId: string; kind: "updated"; from: number | null; to: number } | { productId: string; kind: "skipped"; note: string }>
  > {
    return this.request("/purchase-costs", { method: "POST", body: JSON.stringify({ items }) });
  }

  // Producción
  async getProductionTemplates(businessLineId: string): Promise<ProductionTemplate[]> {
    return this.request(`/production/templates${this.buildParams({ businessLineId })}`);
  }

  async createProduction(data: CreateProductionRequest): Promise<{ product: { id: string; name: string; stock: number }; inputs: number }> {
    return this.request("/production", { method: "POST", body: JSON.stringify(data) });
  }

  // Recipe Items
  async getRecipeItems(page = 1, limit = 10, productId?: string): Promise<PaginatedResponse<RecipeItem>> {
    return this.request(`/recipe-items${this.buildParams({ page, limit, productId })}`);
  }

  async getRecipeItem(id: string): Promise<RecipeItem> {
    return this.request(`/recipe-items/${id}`);
  }

  async createRecipeItem(data: CreateRecipeItemRequest): Promise<RecipeItem> {
    return this.request("/recipe-items", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async updateRecipeItem(id: string, data: UpdateRecipeItemRequest): Promise<RecipeItem> {
    return this.request(`/recipe-items/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    });
  }

  async deleteRecipeItem(id: string): Promise<void> {
    return this.request(`/recipe-items/${id}`, { method: "DELETE" });
  }

  // Ingredient profiles (Alumo)
  async getIngredientProfiles(
    page = 1,
    limit = 10,
    businessLineId?: string,
    search?: string,
    categoryId?: string,
    includeDeactivated = false,
  ): Promise<PaginatedResponse<IngredientProfileRow>> {
    return this.request(
      `/ingredient-profiles${this.buildParams({
        page,
        limit,
        businessLineId,
        search: search?.trim() ? search.trim() : undefined,
        categoryId,
        includeDeactivated: includeDeactivated ? "true" : undefined,
      })}`,
    );
  }

  async getIngredientProfile(productId: string): Promise<IngredientProfileRow> {
    return this.request(`/ingredient-profiles/${productId}`);
  }

  async upsertIngredientProfile(productId: string, data: UpsertIngredientProfileRequest): Promise<IngredientProfileRow> {
    return this.request(`/ingredient-profiles/${productId}`, {
      method: "PUT",
      body: JSON.stringify(data),
    });
  }

  // Recipe cost profiles (Alumo)
  async getRecipeCostProfiles(
    page = 1,
    limit = 10,
    businessLineId?: string,
    search?: string,
    includeDeactivated = false,
  ): Promise<PaginatedResponse<RecipeCostProfile>> {
    return this.request(
      `/recipe-cost-profiles${this.buildParams({
        page,
        limit,
        businessLineId,
        search: search?.trim() ? search.trim() : undefined,
        includeDeactivated: includeDeactivated ? "true" : undefined,
      })}`,
    );
  }

  async getRecipeCostProfile(productId: string): Promise<RecipeCostProfile> {
    return this.request(`/recipe-cost-profiles/${productId}`);
  }

  async createRecipeCostProfile(data: CreateRecipeCostProfileRequest): Promise<RecipeCostProfile> {
    return this.request("/recipe-cost-profiles", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async updateRecipeCostProfile(productId: string, data: UpdateRecipeCostProfileRequest): Promise<RecipeCostProfile> {
    return this.request(`/recipe-cost-profiles/${productId}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    });
  }

  async deleteRecipeCostProfile(productId: string): Promise<{ success: boolean }> {
    return this.request(`/recipe-cost-profiles/${productId}`, { method: "DELETE" });
  }

  async getRecipeCosting(productId: string): Promise<RecipeCosting> {
    return this.request(`/recipe-cost-profiles/${productId}/costing`);
  }

  async getRecipePricing(productId: string): Promise<RecipePricing> {
    return this.request(`/recipe-cost-profiles/${productId}/pricing`);
  }

  // Operational parameters (Alumo)
  async getOperationalParameters(businessLineId: string): Promise<OperationalParameters> {
    return this.request(`/operational-parameters${this.buildParams({ businessLineId })}`);
  }

  async updateOperationalParameters(data: UpsertOperationalParametersRequest): Promise<OperationalParameters> {
    return this.request("/operational-parameters", {
      method: "PATCH",
      body: JSON.stringify(data),
    });
  }

  async addOperationalPartner(data: CreatePartnerRequest): Promise<OperationalParameters> {
    return this.request("/operational-parameters/partners", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async updateOperationalPartner(id: string, data: UpdatePartnerRequest): Promise<OperationalParameters> {
    return this.request(`/operational-parameters/partners/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    });
  }

  async removeOperationalPartner(id: string): Promise<OperationalParameters> {
    return this.request(`/operational-parameters/partners/${id}`, { method: "DELETE" });
  }

  async addFixedCostItem(data: CreateFixedCostItemRequest): Promise<OperationalParameters> {
    return this.request("/operational-parameters/fixed-costs", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async updateFixedCostItem(id: string, data: UpdateFixedCostItemRequest): Promise<OperationalParameters> {
    return this.request(`/operational-parameters/fixed-costs/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    });
  }

  async removeFixedCostItem(id: string): Promise<OperationalParameters> {
    return this.request(`/operational-parameters/fixed-costs/${id}`, { method: "DELETE" });
  }

  async upsertChannelCommission(data: UpsertChannelCommissionRequest): Promise<OperationalParameters> {
    return this.request("/operational-parameters/channel-commissions", {
      method: "PUT",
      body: JSON.stringify(data),
    });
  }

  // Production plan (Alumo)
  async getProductionPlan(businessLineId: string, month: string): Promise<ProductionPlan> {
    return this.request(`/production-plans${this.buildParams({ businessLineId, month })}`);
  }

  async getProductionPlanSummary(businessLineId: string, month: string): Promise<ProductionPlanSummary> {
    return this.request(`/production-plans/summary${this.buildParams({ businessLineId, month })}`);
  }

  async upsertProductionPlanLine(productId: string, data: UpsertProductionPlanLineRequest): Promise<ProductionPlan> {
    return this.request(`/production-plans/lines/${productId}`, {
      method: "PUT",
      body: JSON.stringify(data),
    });
  }

  // Quotes / Presupuestos (Alumo)
  async getQuotes(page = 1, limit = 10, businessLineId?: string): Promise<PaginatedResponse<Quote>> {
    return this.request(`/quotes${this.buildParams({ page, limit, businessLineId })}`);
  }

  async getQuote(id: string): Promise<Quote> {
    return this.request(`/quotes/${id}`);
  }

  async createQuote(data: CreateQuoteRequest): Promise<Quote> {
    return this.request("/quotes", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async updateQuote(id: string, data: UpdateQuoteRequest): Promise<Quote> {
    return this.request(`/quotes/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    });
  }

  async previewQuote(data: CreateQuoteRequest): Promise<QuotePreview> {
    return this.request("/quotes/preview", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async getQuoteSettings(businessLineId: string): Promise<QuoteSettings> {
    return this.request(`/quotes/settings${this.buildParams({ businessLineId })}`);
  }

  async saveQuoteSettings(data: Omit<QuoteSettings, "configured">): Promise<QuoteSettings> {
    return this.request("/quotes/settings", {
      method: "PUT",
      body: JSON.stringify(data),
    });
  }

  async deleteQuote(id: string): Promise<{ success: boolean }> {
    return this.request(`/quotes/${id}`, { method: "DELETE" });
  }

  // Orders
  async getOrders(
    page = 1,
    limit = 10,
    customerId?: string,
    userId?: string,
    dateFrom?: string,
    dateTo?: string,
    minTotal?: number,
    maxTotal?: number,
    paymentStatus?: string,
    delivered?: "true" | "false",
    businessLineId?: string,
    priceListType?: string,
  ): Promise<PaginatedResponse<Order>> {
    return this.request(
      `/orders${this.buildParams({
        page,
        limit,
        customerId,
        userId,
        dateFrom,
        dateTo,
        minTotal,
        maxTotal,
        paymentStatus,
        delivered,
        businessLineId,
        priceListType,
      })}`,
    );
  }

  async getOrder(id: string): Promise<Order> {
    return this.request(`/orders/${id}`);
  }

  async createOrder(data: CreateOrderRequest): Promise<Order> {
    return this.request("/orders", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async updateOrder(id: string, data: UpdateOrderRequest): Promise<Order> {
    return this.request(`/orders/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    });
  }

  async setConsignmentPrices(orderId: string, data: SetConsignmentPricesRequest): Promise<Order> {
    return this.request(`/orders/${orderId}/set-prices`, {
      method: "PATCH",
      body: JSON.stringify(data),
    });
  }

  async returnConsignment(orderId: string, data: ReturnConsignmentRequest): Promise<Order> {
    return this.request(`/orders/${orderId}/return`, {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async createOrderPayment(orderId: string, data: CreateOrderPaymentRequest): Promise<Order> {
    return this.request(`/orders/${orderId}/payments`, {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async updateOrderPayment(orderId: string, paymentId: string, data: UpdateOrderPaymentRequest): Promise<Order> {
    return this.request(`/orders/${orderId}/payments/${paymentId}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    });
  }

  async deleteOrder(id: string): Promise<void> {
    return this.request(`/orders/${id}`, { method: "DELETE" });
  }

  // Notifications
  async getNotifications(page = 1, limit = 20, unreadOnly?: boolean): Promise<NotificationsListResponse> {
    return this.request(`/notifications${this.buildParams({ page, limit, unreadOnly })}`);
  }

  async markNotificationRead(recipientId: string): Promise<{ ok: boolean }> {
    return this.request(`/notifications/${encodeURIComponent(recipientId)}/read`, {
      method: "PATCH",
    });
  }

  async markAllNotificationsRead(): Promise<{ updated: number }> {
    return this.request(`/notifications/read-all`, { method: "PATCH" });
  }
}

// Export singleton instance
export const apiClient = new ApiClient();
