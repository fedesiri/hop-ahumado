import { Injectable } from "@nestjs/common";
import { EventEmitter2 } from "@nestjs/event-emitter";
import { Cron } from "@nestjs/schedule";
import { Logger } from "nestjs-pino";
import { COSTING_INPUTS_CHANGED } from "../common/costing-events";
import { PriceService } from "../price/price.service";
import { PrismaService } from "../prisma/prisma.service";
import { catalogKey, DEFAULT_CATALOG_CSV_URL, fetchCatalog, productKey, type CatalogRow } from "./bierlife-catalog";
import { sendPriceSyncEmail } from "./price-sync-mailer";

export const PRICE_SYNC_COMPLETED = "price_sync.completed";

export type PriceSyncChange = {
  productId: string;
  productName: string;
  catalogId: string;
  oldPrice: number | null;
  oldCost: number | null;
  newPrice: number;
  priceChanged: boolean;
  costChanged: boolean;
};

export type PriceSyncReport = {
  dryRun: boolean;
  startedAt: string;
  catalogRows: number;
  matched: number;
  changes: PriceSyncChange[];
  applied: number;
  /** Productos del sistema que coinciden pero no tienen precio Fábrica activo. */
  withoutFabricaPrice: string[];
  /** Productos que no se tocan porque su costo se calcula desde Ingredientes / Recetas. */
  skippedManaged: string[];
  /** Filas activas de la web que no se pudieron emparejar con ningún producto del sistema. */
  unmatchedCatalog: string[];
  /** Productos del sistema que coinciden con más de una fila de la web. */
  ambiguous: string[];
  errors: string[];
  /** Si no es null, se detectó algo raro y NO se aplicó ningún cambio. */
  aborted: string | null;
};

const SIZES_TO_SYNC = new Set(["500ml", "1l", "lata"]);
const MIN_MATCHED = 10;
const MAX_CHANGED_RATIO = 0.5;
const EPS = 0.005;

@Injectable()
export class PriceSyncService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly priceService: PriceService,
    private readonly events: EventEmitter2,
    private readonly log: Logger,
  ) {}

  /** Todos los días a las 8:00 (Buenos Aires). Solo corre si PRICE_SYNC_ENABLED=true. */
  @Cron(process.env.PRICE_SYNC_CRON ?? "0 8 * * *", { timeZone: "America/Argentina/Buenos_Aires" })
  async scheduledRun(): Promise<void> {
    if (process.env.PRICE_SYNC_ENABLED !== "true") return;
    try {
      await this.run({ dryRun: process.env.PRICE_SYNC_DRY_RUN === "true" });
    } catch (e) {
      this.log.error("price-sync: falló la corrida", e);
    }
  }

  /** `force` salta la salvaguarda de "demasiados cambios"; sirve para la primera sincronización manual. */
  async run({
    dryRun,
    notify = true,
    force = false,
  }: {
    dryRun: boolean;
    notify?: boolean;
    force?: boolean;
  }): Promise<PriceSyncReport> {
    const report: PriceSyncReport = {
      dryRun,
      startedAt: new Date().toISOString(),
      catalogRows: 0,
      matched: 0,
      changes: [],
      applied: 0,
      withoutFabricaPrice: [],
      skippedManaged: [],
      unmatchedCatalog: [],
      ambiguous: [],
      errors: [],
      aborted: null,
    };

    const rows = (await fetchCatalog(process.env.BIERLIFE_CATALOG_CSV_URL ?? DEFAULT_CATALOG_CSV_URL)).filter(
      (r) => r.active && SIZES_TO_SYNC.has(catalogKey(r).size ?? r.size.toLowerCase()),
    );
    report.catalogRows = rows.length;

    const valid = rows.filter((r) => Number.isFinite(r.price) && r.price > 0);
    for (const r of rows) if (!valid.includes(r)) report.errors.push(`Precio inválido en la web: ${r.name} ${r.size}`);

    // Índices de la planilla: base|size -> fila, y base -> filas (para productos sin tamaño en el nombre)
    const byBaseSize = new Map<string, CatalogRow>();
    const byBase = new Map<string, CatalogRow[]>();
    for (const r of valid) {
      const k = catalogKey(r);
      byBaseSize.set(`${k.base}|${k.size}`, r);
      byBase.set(k.base, [...(byBase.get(k.base) ?? []), r]);
    }

    const products = await this.prisma.product.findMany({
      where: {
        deactivationDate: null,
        businessLine: { name: process.env.PRICE_SYNC_BUSINESS_LINE ?? "Cerveza Artesanal" },
      },
      include: {
        prices: { where: { deactivatedAt: null }, orderBy: { createdAt: "desc" } },
        costs: { where: { deactivatedAt: null }, orderBy: { createdAt: "desc" } },
        ingredientProfile: { select: { id: true } },
        recipeCostProfile: { select: { id: true } },
      },
    });

    const matchedCatalogIds = new Set<string>();
    const pending: Array<PriceSyncChange & { priceRowId: string | null }> = [];

    for (const p of products) {
      const pk = productKey(p.name);
      let row: CatalogRow | undefined;
      if (pk.size) {
        row = byBaseSize.get(`${pk.base}|${pk.size}`);
      } else {
        const candidates = byBase.get(pk.base) ?? [];
        if (candidates.length > 1) {
          report.ambiguous.push(`${p.name} (coincide con ${candidates.map((c) => `${c.name} ${c.size}`).join(", ")})`);
          continue;
        }
        row = candidates[0];
      }
      if (!row) continue;
      matchedCatalogIds.add(row.id);
      report.matched++;

      if (p.ingredientProfile || p.recipeCostProfile) {
        report.skippedManaged.push(p.name);
        continue;
      }
      const fabrica = p.prices.find((x) => normalizeList(x.description) === "fabrica");
      if (!fabrica) {
        report.withoutFabricaPrice.push(p.name);
        continue;
      }
      const oldPrice = Number(fabrica.value);
      const costValues = p.costs.map((c) => Number(c.value));
      const costOk = costValues.length === 1 && Math.abs(costValues[0] - row.price) < EPS;
      const priceChanged = Math.abs(oldPrice - row.price) >= EPS;
      const costChanged = !costOk;
      if (!priceChanged && !costChanged) continue;
      pending.push({
        productId: p.id,
        productName: p.name,
        catalogId: row.id,
        oldPrice,
        oldCost: costValues.length ? costValues[0] : null,
        newPrice: row.price,
        priceChanged,
        costChanged,
        priceRowId: fabrica.id,
      });
    }

    for (const r of valid) if (!matchedCatalogIds.has(r.id)) report.unmatchedCatalog.push(`${r.name} ${r.size}`);
    report.changes = pending.map(({ priceRowId: _ignored, ...c }) => c);

    // Salvaguardas: si la planilla vino rota, no tocamos nada.
    if (report.matched < MIN_MATCHED) {
      report.aborted = `Solo ${report.matched} productos emparejados (mínimo ${MIN_MATCHED}); no se aplicó nada.`;
    } else if (!force && pending.length / report.matched > MAX_CHANGED_RATIO) {
      report.aborted = `${pending.length} de ${report.matched} productos cambiarían (más del ${MAX_CHANGED_RATIO * 100}%); parece un error de la planilla, no se aplicó nada.`;
    }

    if (!dryRun && !report.aborted) {
      for (const c of pending) {
        try {
          if (c.priceChanged && c.priceRowId) {
            // replace() archiva el precio viejo, crea el nuevo y sincroniza el costo (precio Fábrica = costo).
            await this.priceService.replace(c.priceRowId, { value: c.newPrice }, { skipCostingRecalc: true });
          } else if (c.costChanged) {
            await this.prisma.$transaction(async (tx) => {
              await tx.cost.updateMany({
                where: { productId: c.productId, deactivatedAt: null },
                data: { deactivatedAt: new Date() },
              });
              await tx.cost.create({ data: { productId: c.productId, value: c.newPrice } });
            });
          }
          report.applied++;
        } catch (e) {
          report.errors.push(`${c.productName}: ${e instanceof Error ? e.message : String(e)}`);
        }
      }
      // Un solo recálculo de costos de recetas para todo el lote (antes era uno por producto).
      if (report.applied > 0) {
        try {
          await this.events.emitAsync(COSTING_INPUTS_CHANGED);
        } catch (e) {
          report.errors.push(`Recálculo de costos de recetas: ${e instanceof Error ? e.message : String(e)}`);
        }
      }
    }

    this.log.log(
      `price-sync dryRun=${dryRun} filas=${report.catalogRows} emparejados=${report.matched} cambios=${report.changes.length} aplicados=${report.applied} errores=${report.errors.length}`,
    );

    const needsAttention = report.changes.length > 0 || report.errors.length > 0 || report.aborted != null;
    if (needsAttention && notify) {
      this.events.emit(PRICE_SYNC_COMPLETED, report);
      try {
        await sendPriceSyncEmail(report);
      } catch (e) {
        this.log.error("price-sync: no se pudo enviar el email", e);
      }
    }
    return report;
  }
}

function normalizeList(description: string | null | undefined): string {
  return (description ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
}
