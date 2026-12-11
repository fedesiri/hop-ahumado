import { Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { classifyBeerFormat } from "./beer-format.util";
import { GetDistributorSuggestedOrderQueryDto } from "./dto/get-distributor-suggested-order.query.dto";

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export interface DistributorSuggestedOrderItem {
  productId: string;
  name: string;
  format: "LITER" | "HALF_LITER";
  currentStock: number;
  targetUnits: number;
  targetBoxes: number;
  /** Unidades a pedir (múltiplo de cajas) para acercar el stock al objetivo. */
  suggestedUnits: number;
  suggestedBoxes: number;
  isDeactivated: boolean;
  /**
   * Último costo activo en DB (no desactivado), por unidad. No hay distinción fábrica en el schema;
   * se usa el registro con `createdAt` más reciente.
   */
  unitCost: number | null;
  costRecordedAt: string | null;
  /** suggestedUnits * unitCost cuando aplica. */
  lineApproximateTotal: number | null;
  /** Unidades vendidas en la ventana de historial (solo modo "sales"; null en modo "targets"). */
  salesUnits: number | null;
  /** % de las ventas de su formato (1 L o ½ L) que representa este estilo (solo modo "sales"). */
  salesSharePct: number | null;
  /** true si el estilo está entre los más vendidos que concentran el pedido (solo modo "sales"). */
  isTopSeller: boolean | null;
}

/** Producto que se pide por unidad suelta (estuches, copas y vasos), sin objetivo ni cajas. */
export interface DistributorSuggestedOrderCase {
  productId: string;
  name: string;
  currentStock: number;
  isDeactivated: boolean;
  unitCost: number | null;
  costRecordedAt: string | null;
}

/** Estuches, copas y vasos reales (sin "/": Estuche/Copa y Estuche/Vaso son combos de promo armados al vender). */
function isCaseProduct(name: string): boolean {
  const n = name.trim().toLowerCase();
  return /^(estuche|copa|vaso)\b/.test(n) && !n.includes("/");
}

export interface DistributorSuggestedOrderUnknown {
  productId: string;
  name: string;
  unit: string;
  currentStock: number;
  isDeactivated: boolean;
}

export interface DistributorSuggestedOrderCostSummary {
  /** Suma de líneas del pedido sugerido que tienen costo. */
  approximateTotal: number;
  orderLinesWithSuggestedUnits: number;
  orderLinesWithCost: number;
  orderLinesMissingCost: number;
  missingCostProductNames: string[];
  /** Explicación breve del criterio (para mostrar al usuario). */
  basis: string;
}

export interface DistributorSuggestedOrderResponse {
  parameters: {
    categoryName: string;
    literTargetBoxes: number;
    halfLiterTargetBoxes: number;
    unitsPerBox: number;
    mode: "targets" | "sales";
    /** Solo modo "sales". */
    salesDays: number | null;
    salesCoveragePct: number | null;
    /** Formatos sin ventas en la ventana: se usó el objetivo fijo para ellos. */
    salesFallbackFormats: Array<"LITER" | "HALF_LITER">;
  };
  items: DistributorSuggestedOrderItem[];
  unknownFormat: DistributorSuggestedOrderUnknown[];
  cases: DistributorSuggestedOrderCase[];
  costSummary: DistributorSuggestedOrderCostSummary;
  copyText: string;
}

@Injectable()
export class DistributorSuggestedOrderService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Por producto, el costo activo con `createdAt` más reciente (históricos vía `deactivatedAt`).
   */
  private async getLatestActiveUnitCostByProductId(
    productIds: string[],
  ): Promise<Map<string, { value: number; createdAt: Date }>> {
    if (productIds.length === 0) return new Map();
    const rows = await this.prisma.cost.findMany({
      where: { productId: { in: productIds }, deactivatedAt: null },
      orderBy: { createdAt: "desc" },
      select: { productId: true, value: true, createdAt: true },
    });
    const map = new Map<string, { value: number; createdAt: Date }>();
    for (const r of rows) {
      if (!map.has(r.productId)) {
        map.set(r.productId, { value: Number(r.value), createdAt: r.createdAt });
      }
    }
    return map;
  }

  /**
   * Modo "sales": mira las unidades vendidas por estilo en los últimos `salesDays` días (pedidos no cancelados)
   * y concentra el pedido en los estilos más vendidos de cada formato.
   *
   * - Se eligen los estilos que, de mayor a menor venta, juntan `salesCoveragePct`% de las ventas del formato.
   * - Los elegidos se reparten el mismo volumen total que con el objetivo fijo (objetivo × cantidad de elegidos),
   *   en proporción a lo que vende cada uno (mínimo 1 caja). El resto queda con objetivo 0 (no se pide).
   * - Si un formato no tuvo ventas en la ventana, se deja el objetivo fijo y se informa.
   *
   * Modifica `items` en el lugar y devuelve los formatos que cayeron al objetivo fijo.
   */
  private async applySalesFocus(
    items: DistributorSuggestedOrderItem[],
    opts: {
      literTargetBoxes: number;
      halfLiterTargetBoxes: number;
      unitsPerBox: number;
      salesDays: number;
      salesCoveragePct: number;
    },
  ): Promise<Array<"LITER" | "HALF_LITER">> {
    const since = new Date(Date.now() - opts.salesDays * 86_400_000);
    const grouped = await this.prisma.orderItem.groupBy({
      by: ["productId"],
      where: {
        productId: { in: items.map((i) => i.productId) },
        order: { cancelledAt: null, createdAt: { gte: since } },
      },
      _sum: { quantity: true },
    });
    const sold = new Map(grouped.map((g) => [g.productId, Math.max(0, Number(g._sum.quantity ?? 0))]));
    for (const i of items) i.salesUnits = sold.get(i.productId) ?? 0;

    const fallback: Array<"LITER" | "HALF_LITER"> = [];
    for (const format of ["LITER", "HALF_LITER"] as const) {
      const baseBoxes = format === "LITER" ? opts.literTargetBoxes : opts.halfLiterTargetBoxes;
      const group = items.filter((i) => i.format === format);
      const active = group.filter((i) => !i.isDeactivated);
      const total = active.reduce((a, i) => a + (i.salesUnits ?? 0), 0);
      if (total <= 0) {
        fallback.push(format);
        continue;
      }

      const ranked = [...active].sort((a, b) => (b.salesUnits ?? 0) - (a.salesUnits ?? 0));
      const top: DistributorSuggestedOrderItem[] = [];
      let cumulative = 0;
      for (const i of ranked) {
        if ((i.salesUnits ?? 0) <= 0 || (cumulative / total) * 100 >= opts.salesCoveragePct) break;
        top.push(i);
        cumulative += i.salesUnits ?? 0;
      }
      const topSales = top.reduce((a, i) => a + (i.salesUnits ?? 0), 0);
      const pool = baseBoxes * top.length;

      for (const i of group) {
        i.salesSharePct = i.isDeactivated ? 0 : roundMoney(((i.salesUnits ?? 0) / total) * 100);
        i.isTopSeller = top.includes(i);
        const boxes = i.isTopSeller ? Math.max(1, Math.round((pool * (i.salesUnits ?? 0)) / topSales)) : 0;
        i.targetBoxes = boxes;
        i.targetUnits = boxes * opts.unitsPerBox;
        const gap = Math.max(0, i.targetUnits - i.currentStock);
        i.suggestedUnits = gap === 0 ? 0 : Math.ceil(gap / opts.unitsPerBox) * opts.unitsPerBox;
        i.suggestedBoxes = i.suggestedUnits === 0 ? 0 : Math.round(i.suggestedUnits / opts.unitsPerBox);
      }
    }
    return fallback;
  }

  async getSuggestedOrder(query: GetDistributorSuggestedOrderQueryDto): Promise<DistributorSuggestedOrderResponse> {
    const literTargetBoxes = query.literTargetBoxes ?? 5;
    const halfLiterTargetBoxes = query.halfLiterTargetBoxes ?? 6;
    const unitsPerBox = query.unitsPerBox ?? 12;
    const categoryName = (query.categoryName ?? "Cerveza").trim() || "Cerveza";

    const literTargetUnits = literTargetBoxes * unitsPerBox;
    const halfLiterTargetUnits = halfLiterTargetBoxes * unitsPerBox;

    const products = await this.prisma.product.findMany({
      where: {
        category: { name: { equals: categoryName, mode: "insensitive" } },
      },
      include: { category: true },
    });

    const items: DistributorSuggestedOrderItem[] = [];
    const unknownFormat: DistributorSuggestedOrderUnknown[] = [];
    const cases: DistributorSuggestedOrderCase[] = [];

    for (const p of products) {
      if (isCaseProduct(p.name)) {
        cases.push({
          productId: p.id,
          name: p.name,
          currentStock: Math.max(0, Math.floor(Number(p.stock) || 0)),
          isDeactivated: p.deactivationDate != null,
          unitCost: null,
          costRecordedAt: null,
        });
        continue;
      }
      const format = classifyBeerFormat(p.name, p.unit);
      const targetUnits = format === "HALF_LITER" ? halfLiterTargetUnits : literTargetUnits;
      const targetBoxes = format === "HALF_LITER" ? halfLiterTargetBoxes : literTargetBoxes;

      const currentStock = Math.max(0, Math.floor(Number(p.stock) || 0));
      const isDeactivated = p.deactivationDate != null;

      if (format === "UNKNOWN") {
        unknownFormat.push({
          productId: p.id,
          name: p.name,
          unit: p.unit,
          currentStock,
          isDeactivated,
        });
        continue;
      }

      const rawGap = Math.max(0, targetUnits - currentStock);
      const suggestedUnits = rawGap === 0 ? 0 : Math.ceil(rawGap / unitsPerBox) * unitsPerBox;
      const suggestedBoxes = suggestedUnits === 0 ? 0 : Math.round(suggestedUnits / unitsPerBox);

      items.push({
        productId: p.id,
        name: p.name,
        format,
        currentStock,
        targetUnits,
        targetBoxes,
        suggestedUnits,
        suggestedBoxes,
        isDeactivated,
        unitCost: null,
        costRecordedAt: null,
        lineApproximateTotal: null,
        salesUnits: null,
        salesSharePct: null,
        isTopSeller: null,
      });
    }

    const mode = query.mode ?? "targets";
    const salesDays = query.salesDays ?? 90;
    const salesCoveragePct = query.salesCoveragePct ?? 80;
    let salesFallbackFormats: Array<"LITER" | "HALF_LITER"> = [];
    if (mode === "sales") {
      salesFallbackFormats = await this.applySalesFocus(items, {
        literTargetBoxes,
        halfLiterTargetBoxes,
        unitsPerBox,
        salesDays,
        salesCoveragePct,
      });
    }

    const sortKey = (a: DistributorSuggestedOrderItem) => [a.format === "LITER" ? 0 : 1, a.name.toLowerCase()] as const;
    items.sort((a, b) => {
      const ka = sortKey(a);
      const kb = sortKey(b);
      if (ka[0] !== kb[0]) return ka[0] - kb[0];
      return ka[1].localeCompare(kb[1], "es");
    });
    unknownFormat.sort((a, b) => a.name.localeCompare(b.name, "es"));
    cases.sort((a, b) => a.name.localeCompare(b.name, "es"));

    const costByProduct = await this.getLatestActiveUnitCostByProductId([
      ...items.map((i) => i.productId),
      ...cases.map((c) => c.productId),
    ]);
    for (const c of cases) {
      const cost = costByProduct.get(c.productId);
      if (cost) {
        c.unitCost = cost.value;
        c.costRecordedAt = cost.createdAt.toISOString();
      }
    }
    for (const row of items) {
      const c = costByProduct.get(row.productId);
      if (c) {
        row.unitCost = c.value;
        row.costRecordedAt = c.createdAt.toISOString();
        if (row.suggestedUnits > 0) {
          row.lineApproximateTotal = roundMoney(row.suggestedUnits * c.value);
        }
      }
    }

    const toOrder = items.filter((i) => i.suggestedUnits > 0);
    let approximateTotal = 0;
    const missingCostProductNames: string[] = [];
    for (const row of toOrder) {
      if (row.lineApproximateTotal != null) {
        approximateTotal += row.lineApproximateTotal;
      } else {
        missingCostProductNames.push(row.name);
      }
    }
    approximateTotal = roundMoney(approximateTotal);
    const orderLinesWithCost = toOrder.filter((r) => r.lineApproximateTotal != null).length;
    const costSummary: DistributorSuggestedOrderCostSummary = {
      approximateTotal,
      orderLinesWithSuggestedUnits: toOrder.length,
      orderLinesWithCost,
      orderLinesMissingCost: missingCostProductNames.length,
      missingCostProductNames,
      basis:
        "Costo unitario: último registro de costo activo (no desactivado) por producto, por fecha de registro.",
    };

    const lines: string[] = [];
    const header = `Pedido sugerido — ${categoryName} (${new Date().toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" })})`;
    lines.push(header);
    if (mode === "sales") {
      lines.push(
        `Reglas: pedido concentrado en los estilos más vendidos (ventas de los últimos ${salesDays} días, estilos que suman el ${salesCoveragePct}% de cada formato); caja = ${unitsPerBox} u.`,
      );
    } else {
      lines.push(
        `Reglas: litro → ${literTargetBoxes} cajas (${literTargetUnits} u); medio litro → ${halfLiterTargetBoxes} cajas (${halfLiterTargetUnits} u); caja = ${unitsPerBox} u.`,
      );
    }
    lines.push("");

    if (toOrder.length === 0) {
      lines.push("(Nada que pedir: todo en o por encima del stock objetivo.)");
    } else {
      for (const row of toOrder) {
        const tag = row.format === "LITER" ? "1L" : "½L";
        const deact = row.isDeactivated ? " [baja]" : "";
        const costBit =
          row.lineApproximateTotal != null
            ? ` — ~$${row.lineApproximateTotal.toLocaleString("es-AR", { maximumFractionDigits: 2, minimumFractionDigits: 2 })}`
            : " — (sin costo activo registrado)";
        lines.push(
          `• ${row.name} (${tag})${deact}: ${row.suggestedUnits} u (${row.suggestedBoxes} cj)${costBit}`,
        );
      }
      lines.push("");
      lines.push(
        `Costo aprox. total (suma de líneas con costo): $${approximateTotal.toLocaleString("es-AR", { maximumFractionDigits: 2, minimumFractionDigits: 2 })}`,
      );
      if (missingCostProductNames.length > 0) {
        lines.push(
          `Sin costo activo (no sumados): ${missingCostProductNames.join(", ")}`,
        );
      }
    }

    if (unknownFormat.length > 0) {
      lines.push("");
      lines.push("Sin clasificar 1L/½L (revisar nombre o unidad del producto):");
      for (const u of unknownFormat) {
        const deact = u.isDeactivated ? " [baja]" : "";
        lines.push(`• ${u.name} (${u.unit})${deact} — stock ${u.currentStock} u`);
      }
    }

    const copyText = lines.join("\n");

    return {
      parameters: {
        categoryName,
        literTargetBoxes,
        halfLiterTargetBoxes,
        unitsPerBox,
        mode,
        salesDays: mode === "sales" ? salesDays : null,
        salesCoveragePct: mode === "sales" ? salesCoveragePct : null,
        salesFallbackFormats,
      },
      items,
      unknownFormat,
      cases,
      costSummary,
      copyText,
    };
  }
}
