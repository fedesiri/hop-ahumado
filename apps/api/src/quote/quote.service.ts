import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { Decimal } from "@prisma/client/runtime/library";
import { buildPaginatedResponse, PaginatedResponse, PAGINATION } from "../common/pagination";
import { OperationalParametersService } from "../operational-parameters/operational-parameters.service";
import { PrismaService } from "../prisma/prisma.service";
import { RecipeCostProfileService } from "../recipe-cost-profile/recipe-cost-profile.service";
import { CreateQuoteDto } from "./dto/create-quote.dto";
import { UpdateQuoteSettingsDto } from "./dto/quote-settings.dto";
import { UpdateQuoteDto } from "./dto/update-quote.dto";
import {
  CalcExtraInput,
  CalcInput,
  CalcItemInput,
  computeControl,
  computeDriverCounts,
  computeQuote,
  DEFAULT_PACKAGING_RULES,
  DEFAULT_TIERS,
  EXTRA_KIND_DEFAULTS,
  EXTRA_KINDS,
  ExtraKind,
  packagingAutoQuantity,
  PackagingRule,
  ProductMetric,
  ReferenceTier,
} from "./quote-calc";

export interface QuoteSettingsView {
  businessLineId: string;
  productMetrics: ProductMetric[];
  packagingRules: PackagingRule[];
  tiers: ReferenceTier[];
  /** false = todavía no se guardó nada: se muestran los valores del Excel como punto de partida. */
  configured: boolean;
}

type PackagingMeta = {
  ruleId: string;
  name: string;
  /** Cantidad que sale de las reglas (null si el presupuesto está guardado y no se recalcula). */
  autoQuantity: number | null;
  /** Cantidad manual cargada, o null si es automática. */
  manualQuantity: number | null;
  /** Hay un insumo sin elegir o sin costo cargado: el costo del packaging queda incompleto. */
  missingCost: boolean;
};

const INCLUDE = {
  items: { include: { product: { select: { id: true, name: true, unit: true } } }, orderBy: { sortOrder: "asc" as const } },
  extras: { orderBy: { sortOrder: "asc" as const } },
  customer: { select: { id: true, name: true } },
};

@Injectable()
export class QuoteService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly recipeCostProfileService: RecipeCostProfileService,
    private readonly operationalParametersService: OperationalParametersService,
  ) {}

  // ---------------------------------------------------------------------------
  // Parámetros del cotizador (métricas por producto, reglas de packaging, tabla de sugeridos)
  // ---------------------------------------------------------------------------

  async getSettings(businessLineId: string): Promise<QuoteSettingsView> {
    const row = await this.prisma.quoteSettings.findUnique({ where: { businessLineId } });
    if (!row) {
      return { businessLineId, productMetrics: [], packagingRules: DEFAULT_PACKAGING_RULES, tiers: DEFAULT_TIERS, configured: false };
    }
    return {
      businessLineId,
      productMetrics: row.productMetrics as unknown as ProductMetric[],
      packagingRules: row.packagingRules as unknown as PackagingRule[],
      tiers: row.tiers as unknown as ReferenceTier[],
      configured: true,
    };
  }

  async saveSettings(dto: UpdateQuoteSettingsDto): Promise<QuoteSettingsView> {
    const line = await this.prisma.businessLine.findUnique({ where: { id: dto.businessLineId } });
    if (!line) throw new BadRequestException(`Línea de negocio con id "${dto.businessLineId}" no encontrada`);
    const ids = new Set<string>();
    for (const r of dto.packagingRules) {
      if (ids.has(r.id)) throw new BadRequestException(`Hay dos reglas de packaging con el mismo id "${r.id}"`);
      ids.add(r.id);
    }
    const data = {
      productMetrics: dto.productMetrics as unknown as Prisma.InputJsonValue,
      packagingRules: dto.packagingRules as unknown as Prisma.InputJsonValue,
      tiers: [...dto.tiers].sort((a, b) => a.upToPeople - b.upToPeople) as unknown as Prisma.InputJsonValue,
    };
    await this.prisma.quoteSettings.upsert({
      where: { businessLineId: dto.businessLineId },
      create: { businessLineId: dto.businessLineId, ...data },
      update: data,
    });
    return this.getSettings(dto.businessLineId);
  }

  // ---------------------------------------------------------------------------
  // Resolución en vivo: precio de carta, costo de receta, comisiones, tarifa, packaging
  // ---------------------------------------------------------------------------

  /** Costo unitario y precios por canal de un producto (receta o producto simple). */
  private async resolveProductPricing(productId: string) {
    const profile = await this.prisma.recipeCostProfile.findUnique({ where: { productId } });
    if (profile) {
      const pricing = await this.recipeCostProfileService.computePricing(productId);
      const prices: Record<string, number | null> = {};
      for (const c of pricing.channels) prices[c.channel] = c.finalPrice ?? null;
      return { unitCost: pricing.costPerUnit as number | null, prices };
    }
    const [cost, priceRows] = await Promise.all([
      this.prisma.cost.findFirst({ where: { productId, deactivatedAt: null }, orderBy: { createdAt: "desc" } }),
      this.prisma.price.findMany({ where: { productId, deactivatedAt: null }, orderBy: { createdAt: "desc" } }),
    ]);
    const prices: Record<string, number | null> = {};
    for (const row of priceRows) {
      const key = (row.description ?? "").trim().toLowerCase();
      if (key && prices[key] === undefined) prices[key] = Number(row.value);
    }
    return { unitCost: cost ? Number(cost.value) : null, prices };
  }

  /** Costo de un insumo de packaging: último costo cargado (o costeo si es una receta). */
  private async resolveComponentCost(productId: string): Promise<number | null> {
    const pricing = await this.resolveProductPricing(productId);
    return pricing.unitCost;
  }

  private async resolvePackaging(
    rules: PackagingRule[],
    counts: ReturnType<typeof computeDriverCounts>,
    manual: Record<string, number>,
  ): Promise<{ extras: CalcExtraInput[]; meta: PackagingMeta[] }> {
    const extras: CalcExtraInput[] = [];
    const meta: PackagingMeta[] = [];
    for (let i = 0; i < rules.length; i++) {
      const rule = rules[i];
      let unitCost = 0;
      let missingCost = rule.components.length === 0;
      for (const comp of rule.components) {
        let cost: number | null = null;
        if (comp.productId) cost = await this.resolveComponentCost(comp.productId);
        if ((cost == null || cost <= 0) && comp.fixedCost != null) cost = comp.fixedCost;
        if (cost == null || cost <= 0) missingCost = true;
        unitCost += cost ?? 0;
      }
      const auto = packagingAutoQuantity(rule, counts);
      const manualQty = manual[rule.id];
      const hasManual = manualQty != null && Number.isFinite(manualQty) && manualQty >= 0;
      extras.push({
        section: "PACKAGING",
        kind: "PACKAGING",
        concept: rule.name,
        quantity: hasManual ? manualQty : auto,
        unit: rule.unit,
        unitCost,
        unitPrice: unitCost, // el packaging se cobra al costo (E41 = K41)
        ruleId: rule.id,
      });
      meta.push({ ruleId: rule.id, name: rule.name, autoQuantity: auto, manualQuantity: hasManual ? manualQty : null, missingCost });
    }
    return { extras, meta };
  }

  /** Resuelve todo lo que depende de datos vivos y arma la entrada del cálculo puro. */
  private async resolveLive(dto: CreateQuoteDto) {
    const channel = dto.channel ?? "catering";
    const extraPct = dto.extraPct ?? 0;
    const settings = await this.getSettings(dto.businessLineId);
    const [commissions, rates] = await Promise.all([
      this.operationalParametersService.getChannelCommissionsMap(dto.businessLineId),
      this.operationalParametersService.getRates(dto.businessLineId),
    ]);

    const productIds = [...new Set(dto.items.map((i) => i.productId))];
    const products = await this.prisma.product.findMany({
      where: { id: { in: productIds } },
      select: { id: true, name: true, unit: true },
    });
    const productById = new Map(products.map((p) => [p.id, p]));
    for (const id of productIds) {
      if (!productById.has(id)) throw new BadRequestException(`Producto con id "${id}" no encontrado`);
    }
    const pricingById = new Map<string, Awaited<ReturnType<QuoteService["resolveProductPricing"]>>>();
    for (const id of productIds) pricingById.set(id, await this.resolveProductPricing(id));

    const items: (CalcItemInput & { manualPrice: number | null; docLabel: string | null; docDetail: string | null; docOptions: string[] })[] =
      dto.items.map((item) => {
        const product = productById.get(item.productId)!;
        const pricing = pricingById.get(item.productId)!;
        const manual = item.manualPrice != null && item.manualPrice > 0 ? item.manualPrice : null;
        const list = pricing.prices[item.channel] ?? null;
        const unitPrice = manual ?? (list != null && list > 0 ? list * (1 + extraPct) : null); // E14
        return {
          productId: item.productId,
          name: product.name,
          unit: product.unit,
          channel: item.channel,
          quantity: item.quantity,
          unitPrice,
          unitCost: pricing.unitCost,
          commissionPct: commissions[item.channel] ?? 0, // S14
          manualPrice: manual,
          docLabel: item.docLabel?.trim() || null,
          docDetail: item.docDetail?.trim() || null,
          docOptions: (item.docOptions ?? []).map((o) => o.trim()).filter(Boolean),
        };
      });

    const hourlyRate = rates.totalOperativeRatePerHour;
    const agregados: (CalcExtraInput & { manualPrice: number | null; sortOrder: number })[] = [];
    (dto.extras ?? []).forEach((e, index) => {
      if (!(e.quantity > 0)) return;
      const def = EXTRA_KIND_DEFAULTS[e.kind];
      const unitCost = e.unitCost ?? (def.hourly ? hourlyRate : 0);
      const manual = e.manualPrice != null ? e.manualPrice : null;
      agregados.push({
        section: "AGREGADO",
        kind: e.kind,
        concept: e.concept?.trim() || def.concept,
        quantity: e.quantity,
        unit: e.unit?.trim() || def.unit,
        unitCost,
        unitPrice: def.charged ? (manual ?? unitCost) : 0, // E30
        manualPrice: manual,
        sortOrder: EXTRA_KINDS.indexOf(e.kind) * 100 + index,
      });
    });

    const counts = computeDriverCounts(items, agregados, settings.productMetrics);
    const packaging = await this.resolvePackaging(settings.packagingRules, counts, dto.packagingManual ?? {});

    const calcInput: CalcInput = {
      peopleCount: dto.peopleCount ?? null,
      discountPct: dto.discountPct ?? 0,
      finalPriceOverride: dto.totalOverride ?? null,
      items,
      extras: [...agregados, ...packaging.extras],
    };
    return { calcInput, items, agregados, packaging, settings, hourlyRate, channel, extraPct };
  }

  private controlFor(
    peopleCount: number | null,
    items: { productId: string; quantity: number }[],
    extras: { kind: string; quantity: number }[],
    settings: QuoteSettingsView,
  ) {
    return computeControl(peopleCount, items, extras, settings.productMetrics, settings.tiers);
  }

  /** Vista previa: calcula con datos vivos sin guardar nada. */
  async preview(dto: CreateQuoteDto) {
    const line = await this.prisma.businessLine.findUnique({ where: { id: dto.businessLineId } });
    if (!line) throw new BadRequestException(`Línea de negocio con id "${dto.businessLineId}" no encontrada`);
    const live = await this.resolveLive(dto);
    const computation = computeQuote(live.calcInput);
    return {
      ...computation,
      packagingMeta: live.packaging.meta,
      hourlyRate: live.hourlyRate,
      control: this.controlFor(dto.peopleCount ?? null, live.items, live.agregados, live.settings),
    };
  }

  // ---------------------------------------------------------------------------
  // CRUD
  // ---------------------------------------------------------------------------

  private async assertCustomer(customerId?: string | null) {
    if (!customerId) return;
    const customer = await this.prisma.customer.findUnique({ where: { id: customerId } });
    if (!customer) throw new BadRequestException(`Cliente con id "${customerId}" no encontrado`);
  }

  private itemRows(live: Awaited<ReturnType<QuoteService["resolveLive"]>>) {
    return live.items.map((i, index) => ({
      productId: i.productId,
      channel: i.channel,
      quantity: i.quantity,
      unitPrice: new Decimal(i.unitPrice ?? 0),
      manualPrice: i.manualPrice != null ? new Decimal(i.manualPrice) : null,
      unitCost: new Decimal(i.unitCost ?? 0),
      commissionPct: i.commissionPct,
      sortOrder: index,
      docLabel: i.docLabel,
      docDetail: i.docDetail,
      docOptions: i.docOptions,
    }));
  }

  private extraRows(live: Awaited<ReturnType<QuoteService["resolveLive"]>>) {
    const agregados = live.agregados.map((e) => ({
      section: e.section,
      kind: e.kind,
      concept: e.concept,
      quantity: e.quantity,
      unit: e.unit,
      unitCost: new Decimal(e.unitCost),
      unitPrice: new Decimal(e.unitPrice),
      manualPrice: e.manualPrice != null ? new Decimal(e.manualPrice) : null,
      ruleId: null as string | null,
      sortOrder: e.sortOrder,
    }));
    const packaging = live.packaging.extras
      .map((e, index) => ({
        section: e.section,
        kind: e.kind,
        concept: e.concept,
        quantity: e.quantity,
        unit: e.unit,
        unitCost: new Decimal(e.unitCost),
        unitPrice: new Decimal(e.unitPrice),
        manualPrice: null as Decimal | null,
        ruleId: e.ruleId ?? null,
        sortOrder: 1000 + index,
      }))
      .filter((e) => e.quantity > 0);
    return [...agregados, ...packaging];
  }

  async create(dto: CreateQuoteDto) {
    const businessLine = await this.prisma.businessLine.findUnique({ where: { id: dto.businessLineId } });
    if (!businessLine) throw new BadRequestException(`Línea de negocio con id "${dto.businessLineId}" no encontrada`);
    await this.assertCustomer(dto.customerId);
    const live = await this.resolveLive(dto);

    const created = await this.prisma.quote.create({
      data: {
        businessLineId: dto.businessLineId,
        customerId: dto.customerId,
        clientName: dto.clientName,
        eventDate: dto.eventDate ? new Date(dto.eventDate) : undefined,
        saleType: dto.saleType,
        peopleCount: dto.peopleCount,
        channel: live.channel,
        extraPct: live.extraPct,
        packagingManual: (dto.packagingManual ?? {}) as Prisma.InputJsonValue,
        docType: dto.docType ?? "EVENTO",
        menuName: dto.menuName?.trim() || undefined,
        totalOverride: dto.totalOverride && dto.totalOverride > 0 ? new Decimal(dto.totalOverride) : undefined,
        validityDays: dto.validityDays ?? 7,
        depositPct: dto.depositPct ?? 0.5,
        infoLines: dto.infoLines ?? undefined,
        discountPct: dto.discountPct ?? 0,
        items: { create: this.itemRows(live) },
        extras: { create: this.extraRows(live) },
      },
    });
    return this.findOne(created.id);
  }

  async findAll(page: number = PAGINATION.defaultPage, limit: number = PAGINATION.defaultLimit, businessLineId?: string): Promise<PaginatedResponse<Record<string, unknown>>> {
    const where = businessLineId ? { businessLineId } : {};
    const skip = (page - 1) * limit;
    const [rows, total] = await Promise.all([
      this.prisma.quote.findMany({ where, orderBy: { createdAt: "desc" }, include: INCLUDE, skip, take: limit }),
      this.prisma.quote.count({ where }),
    ]);
    const data = rows.map((q) => this.toView(q));
    return buildPaginatedResponse(data, total, page, limit);
  }

  async findOne(id: string) {
    const quote = await this.prisma.quote.findUnique({ where: { id }, include: INCLUDE });
    if (!quote) throw new NotFoundException(`Presupuesto con id "${id}" no encontrado`);
    const view = this.toView(quote);
    const settings = await this.getSettings(quote.businessLineId);
    const control = this.controlFor(quote.peopleCount, quote.items, quote.extras, settings);
    return { ...view, control };
  }

  /** Arma la respuesta de un presupuesto guardado: usa los precios y costos guardados, sin recalcular. */
  private toView(q: Prisma.QuoteGetPayload<{ include: typeof INCLUDE }>) {
    const items = q.items.map((i) => ({
      ...i,
      unitPrice: Number(i.unitPrice),
      manualPrice: i.manualPrice == null ? null : Number(i.manualPrice),
      unitCost: Number(i.unitCost),
    }));
    const extras = q.extras.map((e) => ({
      ...e,
      unitCost: Number(e.unitCost),
      unitPrice: Number(e.unitPrice),
      manualPrice: e.manualPrice == null ? null : Number(e.manualPrice),
    }));
    const calc = computeQuote({
      peopleCount: q.peopleCount,
      discountPct: q.discountPct,
      finalPriceOverride: q.totalOverride == null ? null : Number(q.totalOverride),
      items: items.map((i) => ({
        productId: i.productId,
        name: i.product?.name ?? "—",
        unit: i.product?.unit ?? null,
        channel: i.channel,
        quantity: i.quantity,
        unitPrice: i.unitPrice,
        unitCost: i.unitCost,
        commissionPct: i.commissionPct,
      })),
      extras: extras.map((e) => ({
        section: e.section as "AGREGADO" | "PACKAGING",
        kind: e.kind,
        concept: e.concept,
        quantity: e.quantity,
        unit: e.unit,
        unitCost: e.unitCost,
        unitPrice: e.unitPrice,
        ruleId: e.ruleId,
      })),
    });
    const manual = (q.packagingManual ?? {}) as Record<string, number>;
    const packagingMeta: PackagingMeta[] = calc.packaging.map((p) => ({
      ruleId: p.ruleId ?? "",
      name: p.concept,
      autoQuantity: null,
      manualQuantity: p.ruleId && manual[p.ruleId] != null ? manual[p.ruleId] : null,
      missingCost: false,
    }));
    return {
      ...q,
      items,
      extras,
      totalOverride: q.totalOverride == null ? null : Number(q.totalOverride),
      totals: calc.totals,
      breakdown: { lines: calc.lines, agregados: calc.agregados, packaging: calc.packaging, packagingMeta },
    };
  }

  /** Lo que se guardó, en el formato del DTO de creación: sirve para fusionar un cambio parcial. */
  private async storedAsDto(id: string): Promise<CreateQuoteDto> {
    const q = await this.prisma.quote.findUnique({ where: { id }, include: INCLUDE });
    if (!q) throw new NotFoundException(`Presupuesto con id "${id}" no encontrado`);
    return {
      businessLineId: q.businessLineId,
      peopleCount: q.peopleCount ?? undefined,
      channel: q.channel as CreateQuoteDto["channel"],
      extraPct: q.extraPct,
      discountPct: q.discountPct,
      totalOverride: q.totalOverride == null ? undefined : Number(q.totalOverride),
      packagingManual: (q.packagingManual ?? {}) as Record<string, number>,
      items: q.items.map((i) => ({
        productId: i.productId,
        channel: i.channel as CreateQuoteDto["channel"] & string,
        quantity: i.quantity,
        manualPrice: i.manualPrice == null ? undefined : Number(i.manualPrice),
        docLabel: i.docLabel ?? undefined,
        docDetail: i.docDetail ?? undefined,
        docOptions: i.docOptions,
      })),
      extras: q.extras
        .filter((e) => e.section === "AGREGADO")
        .map((e) => ({
          kind: e.kind as ExtraKind,
          concept: e.concept,
          quantity: e.quantity,
          unit: e.unit,
          unitCost: Number(e.unitCost),
          manualPrice: e.manualPrice == null ? undefined : Number(e.manualPrice),
        })),
    };
  }

  async update(id: string, dto: UpdateQuoteDto) {
    const existing = await this.prisma.quote.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException(`Presupuesto con id "${id}" no encontrado`);
    if (dto.customerId !== undefined) await this.assertCustomer(dto.customerId);

    // Se recalcula con lo guardado + los cambios recibidos (precios y costos de hoy).
    const stored = await this.storedAsDto(id);
    const merged: CreateQuoteDto = {
      ...stored,
      ...(dto.peopleCount !== undefined && { peopleCount: dto.peopleCount }),
      ...(dto.channel !== undefined && { channel: dto.channel }),
      ...(dto.extraPct !== undefined && { extraPct: dto.extraPct }),
      ...(dto.discountPct !== undefined && { discountPct: dto.discountPct }),
      ...(dto.totalOverride !== undefined && { totalOverride: dto.totalOverride > 0 ? dto.totalOverride : undefined }),
      ...(dto.packagingManual !== undefined && { packagingManual: dto.packagingManual }),
      ...(dto.items !== undefined && { items: dto.items }),
      ...(dto.extras !== undefined && { extras: dto.extras }),
    };
    const live = await this.resolveLive(merged);

    await this.prisma.$transaction(async (tx) => {
      await tx.quote.update({
        where: { id },
        data: {
          ...(dto.customerId !== undefined && { customerId: dto.customerId }),
          ...(dto.clientName !== undefined && { clientName: dto.clientName }),
          ...(dto.eventDate !== undefined && { eventDate: dto.eventDate ? new Date(dto.eventDate) : null }),
          ...(dto.saleType !== undefined && { saleType: dto.saleType }),
          ...(dto.peopleCount !== undefined && { peopleCount: dto.peopleCount }),
          ...(dto.docType !== undefined && { docType: dto.docType }),
          ...(dto.menuName !== undefined && { menuName: dto.menuName.trim() || null }),
          ...(dto.totalOverride !== undefined && {
            totalOverride: dto.totalOverride > 0 ? new Decimal(dto.totalOverride) : null,
          }),
          ...(dto.validityDays !== undefined && { validityDays: dto.validityDays }),
          ...(dto.depositPct !== undefined && { depositPct: dto.depositPct }),
          ...(dto.infoLines !== undefined && { infoLines: dto.infoLines }),
          ...(dto.discountPct !== undefined && { discountPct: dto.discountPct }),
          channel: live.channel,
          extraPct: live.extraPct,
          packagingManual: (merged.packagingManual ?? {}) as Prisma.InputJsonValue,
        },
      });

      await tx.quoteItem.deleteMany({ where: { quoteId: id } });
      await tx.quoteExtra.deleteMany({ where: { quoteId: id } });
      const itemRows = this.itemRows(live);
      if (itemRows.length > 0) await tx.quoteItem.createMany({ data: itemRows.map((r) => ({ quoteId: id, ...r })) });
      const extraRows = this.extraRows(live);
      if (extraRows.length > 0) await tx.quoteExtra.createMany({ data: extraRows.map((r) => ({ quoteId: id, ...r })) });
    });
    return this.findOne(id);
  }

  async remove(id: string) {
    const existing = await this.prisma.quote.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException(`Presupuesto con id "${id}" no encontrado`);
    await this.prisma.$transaction([
      this.prisma.quoteExtra.deleteMany({ where: { quoteId: id } }),
      this.prisma.quoteItem.deleteMany({ where: { quoteId: id } }),
      this.prisma.quote.delete({ where: { id } }),
    ]);
    return { success: true };
  }
}
