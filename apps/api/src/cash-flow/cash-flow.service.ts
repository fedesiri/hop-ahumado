import { randomUUID } from "node:crypto";
import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { CashMovement, PaymentMethod, Prisma } from "@prisma/client";
import { Decimal } from "@prisma/client/runtime/library";
import { buildPaginatedResponse, PaginatedResponse } from "../common/pagination";
import { firebaseAdmin } from "../auth/firebase-admin";
import { InventoryService } from "../inventory/inventory.service";
import { PurchaseCostService } from "../purchase-cost/purchase-cost.service";
import { PrismaService } from "../prisma/prisma.service";
import {
  CASH_BOX_PAYER,
  CASH_FLOW_CATEGORIES,
  CASH_FLOW_PAYERS,
  CASH_FLOW_PAYMENT_METHODS,
  CASH_FLOW_REIMBURSEMENT_STATUSES,
  findCategory,
  OPEN_REIMBURSEMENT_STATUSES,
  PARTNER_CUSTOMER_NAMES,
} from "./cash-flow.catalog";
import { CreateCashMovementDto } from "./dto/create-cash-movement.dto";
import { GetCashMovementsQueryDto } from "./dto/get-cash-movements-query.dto";
import { GetCashSummaryQueryDto } from "./dto/get-cash-summary-query.dto";
import { UpdateCashMovementDto } from "./dto/update-cash-movement.dto";
import { UpdateCashSnapshotDto } from "./dto/update-cash-snapshot.dto";

export type CashMovementResponse = {
  id: string;
  businessLineId: string;
  date: string;
  type: CashMovement["type"];
  category: string;
  classification: CashMovement["classification"];
  description: string;
  counterparty: string | null;
  amount: number;
  paymentMethod: string | null;
  status: CashMovement["status"];
  payer: string;
  reimbursementStatus: string | null;
  notes: string | null;
  needsReview: boolean;
  hasReceipt: boolean;
  /** Productos que sumaron stock al registrar este gasto (solo en la respuesta de la creación). */
  stockAdded?: {
    productId: string;
    name: string;
    unit: string;
    quantity: number;
    stock: number;
    /** Costo por unidad antes/después de la compra, si se actualizó. */
    cost?: { from: number | null; to: number } | null;
    /** Por qué no se actualizó el costo (cuando correspondía). */
    costNote?: string;
  }[];
};

export type CashSnapshotResponse = {
  cash: number;
  wallet: number;
  total: number;
  asOf: string;
} | null;

const MONTH_NAMES = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];

function toResponse(m: CashMovement): CashMovementResponse {
  return {
    id: m.id,
    businessLineId: m.businessLineId,
    date: m.date.toISOString().slice(0, 10),
    type: m.type,
    category: m.category,
    classification: m.classification,
    description: m.description,
    counterparty: m.counterparty,
    amount: Number(m.amount),
    paymentMethod: m.paymentMethod,
    status: m.status,
    payer: m.payer,
    reimbursementStatus: m.reimbursementStatus,
    notes: m.notes,
    needsReview: m.needsReview,
    hasReceipt: !!m.receiptPath,
  };
}

const RECEIPT_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"];
const RECEIPT_EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

function receiptBucket() {
  const name = process.env.FIREBASE_STORAGE_BUCKET;
  if (!name) {
    throw new BadRequestException("Falta configurar FIREBASE_STORAGE_BUCKET en el servidor");
  }
  return firebaseAdmin.storage().bucket(name);
}

const orderPaymentKey = (paymentId: string) => `order-payment:${paymentId}`;
/** Ingreso pendiente de una orden aún sin cobrar (se convierte al registrar el pago). */
const orderPendingKey = (orderId: string) => `order-pending:${orderId}`;

const ORDER_CATEGORY_BY_PRICE_LIST: Record<string, string> = {
  mayorista: "Venta Mayorista",
  fabrica: "Venta a socios",
  catering: "Eventos",
};

/** Fecha "YYYY-MM-DD" (o ISO) → medianoche UTC de ese día. */
function parseDay(value: string): Date {
  const d = new Date(value.slice(0, 10) + "T00:00:00.000Z");
  if (Number.isNaN(d.getTime())) throw new BadRequestException("Fecha inválida");
  return d;
}

@Injectable()
export class CashFlowService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventory: InventoryService,
    private readonly purchaseCost: PurchaseCostService,
  ) {}

  getConfig() {
    return {
      categories: CASH_FLOW_CATEGORIES,
      paymentMethods: CASH_FLOW_PAYMENT_METHODS,
      payers: CASH_FLOW_PAYERS,
      reimbursementStatuses: CASH_FLOW_REIMBURSEMENT_STATUSES,
      defaultPayer: CASH_BOX_PAYER,
    };
  }

  async findAll(
    query: GetCashMovementsQueryDto,
    page: number,
    limit: number,
  ): Promise<PaginatedResponse<CashMovementResponse> & { totals: { income: number; expense: number } }> {
    const where: Prisma.CashMovementWhereInput = { businessLineId: query.businessLineId };
    if (query.from || query.to) {
      where.date = {
        ...(query.from ? { gte: parseDay(query.from) } : {}),
        ...(query.to ? { lte: parseDay(query.to) } : {}),
      };
    }
    if (query.type) where.type = query.type;
    if (query.status) where.status = query.status;
    if (query.category) where.category = query.category;
    if (query.needsReview) where.needsReview = true;
    const search = query.search?.trim();
    if (search) {
      where.OR = [
        { description: { contains: search, mode: "insensitive" } },
        { counterparty: { contains: search, mode: "insensitive" } },
        { notes: { contains: search, mode: "insensitive" } },
      ];
    }

    const [rows, total, grouped] = await Promise.all([
      this.prisma.cashMovement.findMany({
        where,
        orderBy: [{ date: "desc" }, { createdAt: "desc" }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.cashMovement.count({ where }),
      this.prisma.cashMovement.groupBy({ by: ["type"], where, _sum: { amount: true } }),
    ]);

    const sumOf = (type: "INCOME" | "EXPENSE") =>
      Number(grouped.find((g) => g.type === type)?._sum.amount ?? 0);

    return {
      ...buildPaginatedResponse(rows.map(toResponse), total, page, limit),
      totals: { income: sumOf("INCOME"), expense: sumOf("EXPENSE") },
    };
  }

  async create(dto: CreateCashMovementDto): Promise<CashMovementResponse> {
    const category = this.resolveCategory(dto.category, dto.type);
    const items = dto.stockItems ?? [];
    if (items.length > 0 && dto.type !== "EXPENSE") {
      throw new BadRequestException("Solo los gastos pueden sumar stock");
    }
    const ids = items.map((i) => i.productId);
    if (new Set(ids).size !== ids.length) throw new BadRequestException("Hay un producto repetido en la compra");

    return this.prisma.$transaction(async (tx) => {
      const row = await tx.cashMovement.create({
        data: {
          businessLineId: dto.businessLineId,
          date: parseDay(dto.date),
          type: dto.type,
          category: category.name,
          classification: category.classification,
          description: dto.description.trim(),
          counterparty: dto.counterparty?.trim() || null,
          amount: new Decimal(dto.amount),
          paymentMethod: dto.paymentMethod || null,
          status: dto.status ?? "SETTLED",
          payer: dto.payer?.trim() || CASH_BOX_PAYER,
          reimbursementStatus: dto.reimbursementStatus || null,
          notes: dto.notes?.trim() || null,
          needsReview: dto.needsReview ?? false,
        },
      });

      const stockAdded: NonNullable<CashMovementResponse["stockAdded"]> = [];
      if (items.length > 0) {
        const products = await tx.product.findMany({
          where: { id: { in: ids } },
          select: { id: true, name: true, unit: true, businessLineId: true },
        });
        if (products.length !== ids.length) throw new BadRequestException("Algún producto de la compra no existe");
        const locationId = await this.inventory.getDefaultLocationId(tx, dto.businessLineId);
        const at = new Date(`${dto.date.slice(0, 10)}T12:00:00.000Z`);
        const supplier = dto.counterparty?.trim();
        const reason = `Compra: ${dto.description.trim()}${supplier ? ` - ${supplier}` : ""} (gasto de caja)`;
        for (const item of items) {
          const p = products.find((x) => x.id === item.productId)!;
          await this.inventory.applyBalanceDelta(tx, p.id, locationId, item.quantity);
          await tx.stockMovement.create({
            data: { productId: p.id, quantity: item.quantity, type: "IN", reason, locationId, createdAt: at },
          });
          const fresh = await tx.product.findUnique({ where: { id: p.id }, select: { stock: true } });
          stockAdded.push({ productId: p.id, name: p.name, unit: p.unit, quantity: item.quantity, stock: fresh?.stock ?? 0 });
        }
      }
      return { ...toResponse(row), ...(stockAdded.length > 0 ? { stockAdded } : {}) };
    }).then(async (result) => {
      if (items.length === 0 || dto.updateCosts === false || !result.stockAdded) return result;
      // El costo se actualiza fuera de la transacción: si falla, el gasto y el stock ya quedaron bien.
      const toCost = result.stockAdded.flatMap((entry) => {
        const item = items.find((i) => i.productId === entry.productId)!;
        const paid = item.amount ?? (items.length === 1 ? dto.amount : undefined);
        return paid != null && paid > 0 ? [{ productId: entry.productId, quantity: item.quantity, amount: paid }] : [];
      });
      const outcomes = await this.purchaseCost.applyMany(toCost);
      for (const entry of result.stockAdded) {
        const o = outcomes.find((x) => x.productId === entry.productId);
        if (!o) continue;
        if (o.kind === "updated") entry.cost = { from: o.from, to: o.to };
        else entry.costNote = o.note;
      }
      return result;
    });
  }

  async update(id: string, dto: UpdateCashMovementDto): Promise<CashMovementResponse> {
    const current = await this.prisma.cashMovement.findUnique({ where: { id } });
    if (!current) throw new NotFoundException(`No existe el movimiento "${id}"`);

    const data: Prisma.CashMovementUpdateInput = {};
    const type = dto.type ?? current.type;
    if (dto.category !== undefined || dto.type !== undefined) {
      const category = this.resolveCategory(dto.category ?? current.category, type);
      data.category = category.name;
      data.classification = category.classification;
      data.type = type;
    }
    if (dto.date !== undefined) data.date = parseDay(dto.date);
    if (dto.description !== undefined) data.description = dto.description.trim();
    if (dto.counterparty !== undefined) data.counterparty = dto.counterparty.trim() || null;
    if (dto.amount !== undefined) data.amount = new Decimal(dto.amount);
    if (dto.paymentMethod !== undefined) data.paymentMethod = dto.paymentMethod || null;
    if (dto.status !== undefined) data.status = dto.status;
    if (dto.payer !== undefined) data.payer = dto.payer.trim() || CASH_BOX_PAYER;
    if (dto.reimbursementStatus !== undefined) data.reimbursementStatus = dto.reimbursementStatus || null;
    if (dto.notes !== undefined) data.notes = dto.notes.trim() || null;
    if (dto.needsReview !== undefined) data.needsReview = dto.needsReview;

    const row = await this.prisma.cashMovement.update({ where: { id }, data });
    return toResponse(row);
  }

  async remove(id: string): Promise<void> {
    const found = await this.prisma.cashMovement.findUnique({ where: { id }, select: { id: true, receiptPath: true } });
    if (!found) throw new NotFoundException(`No existe el movimiento "${id}"`);
    await this.prisma.cashMovement.delete({ where: { id } });
    if (found.receiptPath) await this.deleteReceiptFile(found.receiptPath);
  }

  async uploadReceipt(
    id: string,
    file: { buffer: Buffer; mimetype: string } | undefined,
  ): Promise<CashMovementResponse> {
    if (!file) throw new BadRequestException("Falta el archivo del ticket");
    if (!RECEIPT_MIME_TYPES.includes(file.mimetype)) {
      throw new BadRequestException("El ticket debe ser una imagen JPG, PNG o WEBP");
    }
    const current = await this.prisma.cashMovement.findUnique({ where: { id } });
    if (!current) throw new NotFoundException(`No existe el movimiento "${id}"`);

    const bucket = receiptBucket();
    const path = `cash-receipts/${id}/${randomUUID()}.${RECEIPT_EXTENSIONS[file.mimetype]}`;
    await bucket.file(path).save(file.buffer, { contentType: file.mimetype, resumable: false });
    const row = await this.prisma.cashMovement.update({ where: { id }, data: { receiptPath: path } });
    if (current.receiptPath) await this.deleteReceiptFile(current.receiptPath);
    return toResponse(row);
  }

  async getReceipt(id: string): Promise<{ buffer: Buffer; contentType: string }> {
    const row = await this.prisma.cashMovement.findUnique({ where: { id }, select: { receiptPath: true } });
    if (!row?.receiptPath) throw new NotFoundException("El movimiento no tiene ticket");
    const file = receiptBucket().file(row.receiptPath);
    const [[buffer], [meta]] = await Promise.all([file.download(), file.getMetadata()]);
    return { buffer, contentType: String(meta.contentType ?? "image/jpeg") };
  }

  async removeReceipt(id: string): Promise<CashMovementResponse> {
    const current = await this.prisma.cashMovement.findUnique({ where: { id } });
    if (!current) throw new NotFoundException(`No existe el movimiento "${id}"`);
    const row = await this.prisma.cashMovement.update({ where: { id }, data: { receiptPath: null } });
    if (current.receiptPath) await this.deleteReceiptFile(current.receiptPath);
    return toResponse(row);
  }

  private async deleteReceiptFile(path: string): Promise<void> {
    try {
      await receiptBucket().file(path).delete({ ignoreNotFound: true });
    } catch {
      // Un archivo huérfano no debe romper la operación.
    }
  }

  async getSnapshot(businessLineId: string): Promise<CashSnapshotResponse> {
    const row = await this.prisma.cashSnapshot.findFirst({
      where: { businessLineId },
      orderBy: [{ asOf: "desc" }, { createdAt: "desc" }],
    });
    if (!row) return null;
    const cash = Number(row.cash);
    const wallet = Number(row.wallet);
    return { cash, wallet, total: cash + wallet, asOf: row.asOf.toISOString().slice(0, 10) };
  }

  async saveSnapshot(dto: UpdateCashSnapshotDto): Promise<CashSnapshotResponse> {
    const asOf = dto.asOf ? parseDay(dto.asOf) : parseDay(new Date().toISOString());
    await this.prisma.cashSnapshot.create({
      data: {
        businessLineId: dto.businessLineId,
        cash: new Decimal(dto.cash),
        wallet: new Decimal(dto.wallet),
        asOf,
      },
    });
    return this.getSnapshot(dto.businessLineId);
  }

  async getSummary(query: GetCashSummaryQueryDto) {
    const { businessLineId } = query;
    const year = query.year ?? 0;
    const month = query.month ?? 0;

    const all = await this.prisma.cashMovement.findMany({
      where: { businessLineId },
      select: {
        id: true,
        date: true,
        type: true,
        category: true,
        classification: true,
        description: true,
        counterparty: true,
        paymentMethod: true,
        notes: true,
        amount: true,
        status: true,
        payer: true,
        reimbursementStatus: true,
      },
    });

    const inPeriod = all.filter((m) => {
      if (year && m.date.getUTCFullYear() !== year) return false;
      if (month && m.date.getUTCMonth() + 1 !== month) return false;
      return true;
    });

    let income = 0;
    let operatingExpense = 0;
    let investmentExpense = 0;
    let financingExpense = 0;
    const byCategory = new Map<string, { type: string; classification: string; amount: number }>();
    for (const m of inPeriod) {
      const amount = Number(m.amount);
      if (m.type === "INCOME") income += amount;
      else if (m.classification === "INVESTMENT") investmentExpense += amount;
      else if (m.classification === "FINANCING") financingExpense += amount;
      else operatingExpense += amount;
      const entry = byCategory.get(m.category) ?? {
        type: m.type,
        classification: m.classification,
        amount: 0,
      };
      entry.amount += amount;
      byCategory.set(m.category, entry);
    }

    const categoryRows = (type: "INCOME" | "EXPENSE") => {
      const known = CASH_FLOW_CATEGORIES.filter((c) => c.type === type).map((c) => c.name);
      const extra = [...byCategory.entries()]
        .filter(([name, v]) => v.type === type && !known.includes(name))
        .map(([name]) => name);
      return [...known, ...extra].map((name) => {
        const v = byCategory.get(name);
        return {
          category: name,
          classification: v?.classification ?? findCategory(name)?.classification ?? "OPERATING",
          amount: v?.amount ?? 0,
        };
      });
    };

    const monthlyYear = year || new Date().getUTCFullYear();
    const monthly = MONTH_NAMES.map((label, i) => {
      let mIncome = 0;
      let mOperating = 0;
      let mInvestment = 0;
      let mFinancing = 0;
      for (const m of all) {
        if (m.date.getUTCFullYear() !== monthlyYear || m.date.getUTCMonth() !== i) continue;
        const amount = Number(m.amount);
        if (m.type === "INCOME") mIncome += amount;
        else if (m.classification === "INVESTMENT") mInvestment += amount;
        else if (m.classification === "FINANCING") mFinancing += amount;
        else mOperating += amount;
      }
      return {
        month: i + 1,
        label,
        income: mIncome,
        operatingExpense: mOperating,
        investmentExpense: mInvestment,
        financingExpense: mFinancing,
        operatingResult: mIncome - mOperating,
        totalResult: mIncome - mOperating - mInvestment,
      };
    });

    // Deudas con socios: histórico completo, independiente del período.
    // Además del total, se devuelven los movimientos concretos detrás de cada número (`openItems`)
    // y los que no tienen estado de reembolso y por eso no cuentan en el saldo (`unratedItems`).
    type PartnerItem = {
      id: string;
      date: string;
      type: "INCOME" | "EXPENSE";
      description: string;
      counterparty: string | null;
      amount: number;
      paymentMethod: string | null;
      notes: string | null;
      reimbursementStatus: string | null;
    };
    const toItem = (m: (typeof all)[number]): PartnerItem => ({
      id: m.id,
      date: m.date.toISOString().slice(0, 10),
      type: m.type as "INCOME" | "EXPENSE",
      description: m.description,
      counterparty: m.counterparty,
      amount: Number(m.amount),
      paymentMethod: m.paymentMethod,
      notes: m.notes,
      reimbursementStatus: m.reimbursementStatus,
    });
    type PartnerOrder = {
      id: string;
      date: string;
      /** Parte de la orden que corresponde a esta línea de negocio. */
      total: number;
      /** Lo que falta cobrar de esa parte. */
      remaining: number;
      delivered: boolean;
    };
    const partners = new Map<
      string,
      {
        paidExpenses: number;
        collectedIncome: number;
        openItems: PartnerItem[];
        unratedItems: PartnerItem[];
        unpaidOrders: PartnerOrder[];
        unpaidOrdersTotal: number;
      }
    >();
    const partnerEntry = (name: string) => {
      let entry = partners.get(name);
      if (!entry) {
        entry = {
          paidExpenses: 0,
          collectedIncome: 0,
          openItems: [],
          unratedItems: [],
          unpaidOrders: [],
          unpaidOrdersTotal: 0,
        };
        partners.set(name, entry);
      }
      return entry;
    };
    for (const m of [...all].sort((a, b) => a.date.getTime() - b.date.getTime())) {
      if (m.payer === CASH_BOX_PAYER) continue;
      if (!m.reimbursementStatus) {
        partnerEntry(m.payer).unratedItems.push(toItem(m));
        continue;
      }
      if (!OPEN_REIMBURSEMENT_STATUSES.includes(m.reimbursementStatus)) continue;
      const entry = partnerEntry(m.payer);
      if (m.type === "EXPENSE") entry.paidExpenses += Number(m.amount);
      else entry.collectedIncome += Number(m.amount);
      entry.openItems.push(toItem(m));
    }
    // Órdenes sin pagar de cada socio como cliente, solo la parte de esta línea de negocio.
    const normalize = (v: string) =>
      v
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .trim()
        .toLowerCase();
    const partnerByCustomer = new Map(Object.entries(PARTNER_CUSTOMER_NAMES).map(([p, c]) => [normalize(c), p]));
    const partnerCustomers = (await this.prisma.customer.findMany({ select: { id: true, name: true } })).filter((c) =>
      partnerByCustomer.has(normalize(c.name)),
    );
    if (partnerCustomers.length > 0) {
      const partnerOrders = await this.prisma.order.findMany({
        where: { customerId: { in: partnerCustomers.map((c) => c.id) }, cancelledAt: null },
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          customerId: true,
          createdAt: true,
          deliveredAt: true,
          total: true,
          payments: { select: { amount: true } },
          orderItems: { select: { quantity: true, price: true, product: { select: { businessLineId: true } } } },
        },
      });
      const nameByCustomerId = new Map(partnerCustomers.map((c) => [c.id, partnerByCustomer.get(normalize(c.name))!]));
      for (const o of partnerOrders) {
        const total = Number(o.total);
        const paid = o.payments.reduce((s, x) => s + Number(x.amount), 0);
        if (total <= 0 || total - paid <= 0.01) continue;
        const lineSubtotal = o.orderItems
          .filter((i) => i.product.businessLineId === businessLineId)
          .reduce((s, i) => s + Number(i.quantity) * Number(i.price ?? 0), 0);
        if (lineSubtotal <= 0) continue;
        const share = Math.min(1, lineSubtotal / total);
        const remaining = (total - paid) * share;
        const entry = partnerEntry(nameByCustomerId.get(o.customerId!)!);
        entry.unpaidOrders.push({
          id: o.id,
          date: o.createdAt.toISOString().slice(0, 10),
          total: lineSubtotal,
          remaining,
          delivered: o.deliveredAt !== null,
        });
        entry.unpaidOrdersTotal += remaining;
      }
    }
    const partnerNames = [
      ...CASH_FLOW_PAYERS.filter((p) => p !== CASH_BOX_PAYER),
      ...[...partners.keys()].filter((p) => !(CASH_FLOW_PAYERS as readonly string[]).includes(p)),
    ];
    const partnerDebts = partnerNames.map((name) => {
      const v = partners.get(name) ?? {
        paidExpenses: 0,
        collectedIncome: 0,
        openItems: [],
        unratedItems: [],
        unpaidOrders: [],
        unpaidOrdersTotal: 0,
      };
      return { partner: name, ...v, owed: v.paidExpenses - v.collectedIncome - v.unpaidOrdersTotal };
    });
    const partnerDebtTotal = partnerDebts.reduce((s, p) => s + p.owed, 0);

    const own = all.filter((m) => m.payer === CASH_BOX_PAYER && m.status === "PENDING");
    const pendingReceivable = own.filter((m) => m.type === "INCOME").reduce((s, m) => s + Number(m.amount), 0);
    const pendingPayable = own.filter((m) => m.type === "EXPENSE").reduce((s, m) => s + Number(m.amount), 0);

    // Capital parado: stock actual valuado al costo activo de cada producto.
    const stockProducts = await this.prisma.product.findMany({
      where: { businessLineId, stock: { gt: 0 } },
      select: {
        id: true,
        name: true,
        unit: true,
        stock: true,
        costs: { where: { deactivatedAt: null }, orderBy: { createdAt: "desc" }, take: 1, select: { value: true } },
      },
    });
    const inventory = stockProducts
      .map((p) => {
        const unitCost = p.costs[0] ? Number(p.costs[0].value) : null;
        return {
          productId: p.id,
          name: p.name,
          unit: p.unit,
          quantity: p.stock,
          unitCost,
          value: unitCost === null ? 0 : p.stock * unitCost,
        };
      })
      .sort((a, b) => b.value - a.value);
    const inventoryValue = inventory.reduce((s, i) => s + i.value, 0);

    const snapshot = await this.getSnapshot(businessLineId);
    const cashTotal = snapshot?.total ?? 0;
    const operatingResult = income - operatingExpense;

    return {
      period: { year, month },
      monthlyYear,
      income,
      operatingExpense,
      investmentExpense,
      financingExpense,
      operatingResult,
      operatingMarginPct: income > 0 ? (operatingResult / income) * 100 : null,
      totalResult: operatingResult - investmentExpense,
      incomeByCategory: categoryRows("INCOME"),
      expenseByCategory: categoryRows("EXPENSE"),
      monthly,
      snapshot,
      partnerDebts,
      partnerDebtTotal,
      availableCash: cashTotal - partnerDebtTotal,
      pendingReceivable,
      pendingPayable,
      inventoryValue,
      inventory,
      reviewCount: await this.prisma.cashMovement.count({ where: { businessLineId, needsReview: true } }),
    };
  }

  /**
   * Refleja un pago de orden como ingreso cobrado. Solo aplica a Alumo (MEAT);
   * se llama dentro de la transacción que crea el pago. Idempotente por externalKey.
   */
  async recordOrderPayment(
    tx: Prisma.TransactionClient,
    payment: { id: string; amount: Decimal; method: PaymentMethod; createdAt: Date },
    order: {
      id: string;
      priceListType: string | null;
      customer: { name: string } | null;
      orderItems: { product: { businessLineId: string } }[];
    },
  ): Promise<void> {
    const businessLineId = order.orderItems[0]?.product.businessLineId;
    if (!businessLineId) return;
    const line = await tx.businessLine.findUnique({ where: { id: businessLineId }, select: { slug: true } });
    if (line?.slug !== "MEAT") return;

    const category = ORDER_CATEGORY_BY_PRICE_LIST[order.priceListType ?? ""] ?? "Venta directa";
    const customer = order.customer?.name;
    const externalKey = orderPaymentKey(payment.id);
    const date = parseDay(new Date(payment.createdAt.getTime() - 3 * 3600 * 1000).toISOString()); // día en Argentina (UTC-3)
    const paymentMethod = payment.method === "CASH" ? "Efectivo" : "Transferencia";

    // Si la orden ya tenía un ingreso pendiente (carga histórica), se cobra ese en vez de duplicarlo.
    const pending = await tx.cashMovement.findUnique({ where: { externalKey: orderPendingKey(order.id) } });
    if (pending) {
      const remaining = Number(pending.amount) - Number(payment.amount);
      if (remaining <= 0.5) {
        await tx.cashMovement.update({
          where: { id: pending.id },
          data: { externalKey, status: "SETTLED", amount: payment.amount, paymentMethod, date },
        });
        return;
      }
      await tx.cashMovement.update({ where: { id: pending.id }, data: { amount: new Decimal(remaining) } });
    }
    await tx.cashMovement.upsert({
      where: { externalKey },
      create: {
        externalKey,
        businessLineId,
        date,
        type: "INCOME",
        category,
        classification: "OPERATING",
        description: `Orden ${order.id.slice(0, 8)}${customer ? ` - ${customer}` : ""}`,
        counterparty: customer ?? null,
        amount: payment.amount,
        paymentMethod,
        status: "SETTLED",
        payer: CASH_BOX_PAYER,
        notes: "Generado automáticamente desde una orden",
      },
      update: { paymentMethod },
    });
  }

  /** Mantiene el medio de pago del ingreso asociado cuando se edita el pago. */
  async syncOrderPaymentMethod(tx: Prisma.TransactionClient, paymentId: string, method: PaymentMethod): Promise<void> {
    await tx.cashMovement.updateMany({
      where: { externalKey: orderPaymentKey(paymentId) },
      data: { paymentMethod: method === "CASH" ? "Efectivo" : "Transferencia" },
    });
  }

  /** Borra los ingresos generados por los pagos de una orden que se elimina. */
  async removeOrderPayments(tx: Prisma.TransactionClient, orderId: string, paymentIds: string[]): Promise<void> {
    await tx.cashMovement.deleteMany({
      where: { externalKey: { in: [orderPendingKey(orderId), ...paymentIds.map(orderPaymentKey)] } },
    });
  }

  private resolveCategory(name: string, type: "INCOME" | "EXPENSE") {
    const category = findCategory(name);
    if (!category) throw new BadRequestException(`Categoría inválida: "${name}"`);
    if (category.type !== type) {
      throw new BadRequestException(`La categoría "${name}" no corresponde a un ${type === "INCOME" ? "ingreso" : "egreso"}`);
    }
    return category;
  }
}
