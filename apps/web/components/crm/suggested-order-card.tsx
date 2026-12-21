"use client";

import { apiClient } from "@/lib/api-client";
import dayjs from "@/lib/dayjs";
import { formatCurrency } from "@/lib/format-currency";
import type { PriceType } from "@/lib/order-calculator/price-types";
import { fetchPriceMap } from "@/lib/price-list-pdf";
import {
  availableByLine,
  buildOrderSuggestion,
  fitQuantitiesToStock,
  SUGGESTION_WINDOW,
  type StockContext,
} from "@/lib/suggested-order";
import type { Order } from "@/lib/types";
import { fetchAllPages } from "@/lib/utils";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

/** Las mismas claves que usa la calculadora de pedidos para recordar lo último que se armó. */
const CALC_KEYS = {
  priceType: "order-calc-price-type",
  customerId: "order-calc-customer-id",
  quantities: "order-calc-quantities",
};
const CALC_PRICE_TYPES = ["mayorista", "minorista", "fabrica"];

const unitLabel = (unit: string) => (unit === "KG" ? "kg" : unit === "L" ? "L" : "u.");
const fmtQty = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace(".", ","));

export function SuggestedOrderCard({
  orders,
  customerId,
  businessLineId,
}: {
  orders: Order[];
  customerId: string;
  businessLineId: string;
}) {
  const router = useRouter();
  const suggestion = useMemo(() => buildOrderSuggestion(orders), [orders]);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [prices, setPrices] = useState<Map<string, number>>(new Map());
  const [stock, setStock] = useState<StockContext | null>(null);
  const [stockError, setStockError] = useState(false);
  const [limitByStock, setLimitByStock] = useState(true);

  const listType = suggestion?.priceListType ?? "minorista";

  // Precios vigentes de la lista que usa el cliente.
  useEffect(() => {
    let cancelled = false;
    fetchPriceMap(listType as PriceType, businessLineId)
      .then((m) => !cancelled && setPrices(m))
      .catch(() => !cancelled && setPrices(new Map()));
    return () => {
      cancelled = true;
    };
  }, [listType, businessLineId]);

  // Stock actual (sumando las ubicaciones de la línea) y recetas de los productos sugeridos.
  useEffect(() => {
    if (!suggestion) return;
    let cancelled = false;
    setStock(null);
    setStockError(false);
    void (async () => {
      try {
        const locations = await apiClient.getStockLocations(businessLineId);
        const lineProductIds = suggestion.lines.map((l) => l.productId);
        const [rowsPerLocation, recipePages, products] = await Promise.all([
          Promise.all(locations.map((l) => apiClient.getStockBalancesAtLocation(l.id))),
          Promise.all(lineProductIds.map((id) => apiClient.getRecipeItems(1, 100, id))),
          fetchAllPages((page) => apiClient.getProducts(page, 100, false, undefined, undefined, businessLineId)),
        ]);
        const balances: Record<string, number> = {};
        for (const rows of rowsPerLocation) for (const r of rows) balances[r.productId] = (balances[r.productId] ?? 0) + Number(r.quantity);
        const recipes: StockContext["recipes"] = {};
        const names: Record<string, string> = {};
        lineProductIds.forEach((id, i) => {
          recipes[id] = (recipePages[i].data ?? []).map((r) => {
            if (r.ingredient) names[r.ingredientId] = r.ingredient.name;
            return { ingredientId: r.ingredientId, quantity: Number(r.quantity) };
          });
        });
        for (const l of suggestion.lines) names[l.productId] = l.name;
        // Packaging y descartables (bolsas, potes, etiquetas, cubiertos…) no frenan el pedido.
        const ignored = new Set(
          products.filter((p) => /packaging|descartable/i.test(p.category?.name ?? "")).map((p) => p.id),
        );
        if (!cancelled) setStock({ balances, recipes, names, ignored });
      } catch {
        if (!cancelled) setStockError(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [suggestion, businessLineId]);

  const habitual = useMemo(
    () => Object.fromEntries((suggestion?.lines ?? []).map((l) => [l.productId, l.quantity])),
    [suggestion],
  );
  const available = useMemo(
    () => (suggestion && stock ? availableByLine(suggestion.lines, stock) : null),
    [suggestion, stock],
  );
  const fitted = useMemo(
    () => (suggestion && stock ? fitQuantitiesToStock(suggestion.lines, habitual, stock) : null),
    [suggestion, stock, habitual],
  );

  // Cantidades de partida: lo habitual, recortado al stock si está activado y ya cargó.
  useEffect(() => {
    setQuantities(limitByStock && fitted ? fitted : habitual);
  }, [habitual, fitted, limitByStock]);

  if (!suggestion || suggestion.lines.length === 0) {
    return (
      <div style={{ padding: 16, borderRadius: 12, background: "var(--ha-bg-card)", border: "1px solid var(--ha-border)" }}>
        <h3 style={{ margin: "0 0 6px", color: "var(--ha-text)", fontSize: 14, fontWeight: 600 }}>Pedido sugerido</h3>
        <div style={{ color: "var(--ha-text-3)", fontSize: 13 }}>
          Todavía no hay pedidos suficientes de este cliente para sugerir uno.
        </div>
      </div>
    );
  }

  const unitPrice = (productId: string, lastPrice: number | null) => prices.get(productId) ?? lastPrice ?? 0;
  const total = suggestion.lines.reduce((acc, l) => acc + (quantities[l.productId] ?? 0) * unitPrice(l.productId, l.lastPrice), 0);
  const anyQty = Object.values(quantities).some((q) => q > 0);
  const shortLines = fitted ? suggestion.lines.filter((l) => (fitted[l.productId] ?? 0) < l.quantity) : [];

  const daysToNext = suggestion.nextOrderAt ? dayjs(suggestion.nextOrderAt).startOf("day").diff(dayjs().startOf("day"), "day") : null;
  const cadenceText = suggestion.intervalDays
    ? `Suele pedir cada ~${suggestion.intervalDays} días. ` +
      (daysToNext === null
        ? ""
        : daysToNext > 0
          ? `Le tocaría pedir de nuevo en ${daysToNext} día${daysToNext !== 1 ? "s" : ""} (${dayjs(suggestion.nextOrderAt).format("DD/MM")}).`
          : daysToNext === 0
            ? "Le toca pedir hoy."
            : `Ya le tocaba pedir hace ${-daysToNext} día${daysToNext !== -1 ? "s" : ""} (${dayjs(suggestion.nextOrderAt).format("DD/MM")}).`)
    : null;

  const setQty = (productId: string, value: string) => {
    const n = Number(value.replace(",", "."));
    setQuantities((q) => ({ ...q, [productId]: Number.isFinite(n) && n >= 0 ? n : 0 }));
  };

  const openInCalculator = () => {
    const chosen = Object.fromEntries(Object.entries(quantities).filter(([, q]) => q > 0));
    try {
      localStorage.setItem(CALC_KEYS.quantities, JSON.stringify(chosen));
      localStorage.setItem(CALC_KEYS.customerId, customerId);
      if (CALC_PRICE_TYPES.includes(listType)) localStorage.setItem(CALC_KEYS.priceType, listType);
    } catch {
      // sin localStorage la calculadora abre vacía
    }
    router.push("/orders/calculator");
  };

  return (
    <div style={{ padding: 16, borderRadius: 12, background: "var(--ha-bg-card)", border: "1px solid var(--ha-border)" }}>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 4 }}>
        <h3 style={{ margin: 0, color: "var(--ha-text)", fontSize: 14, fontWeight: 600 }}>Pedido sugerido</h3>
        <button type="button" className="ha-btn ha-btn--primary" onClick={openInCalculator} disabled={!anyQty}>
          Armar este pedido
        </button>
      </div>
      <div style={{ color: "var(--ha-text-3)", fontSize: 12, marginBottom: 10 }}>
        {suggestion.basedOnLastOrder
          ? "Sus pedidos son muy variados y no hay productos que se repitan: se propone repetir el último pedido. "
          : `Armado con lo que suele pedir: productos que aparecen en al menos la mitad de sus últimos ${suggestion.ordersAnalyzed} pedido${suggestion.ordersAnalyzed !== 1 ? "s" : ""} (se miran hasta ${SUGGESTION_WINDOW}), con la cantidad habitual. `}
        Podés ajustar las cantidades antes de armarlo.
      </div>

      <label style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--ha-text-2, var(--ha-text))", fontSize: 13, marginBottom: 10, cursor: "pointer" }}>
        <input type="checkbox" checked={limitByStock} onChange={(e) => setLimitByStock(e.target.checked)} />
        Ajustar las cantidades al stock disponible
      </label>

      {stockError && (
        <div style={{ color: "#fbbf24", fontSize: 12, marginBottom: 8 }}>No se pudo leer el stock: las cantidades no están ajustadas.</div>
      )}
      {!stock && !stockError && <div style={{ color: "var(--ha-text-3)", fontSize: 12, marginBottom: 8 }}>Leyendo stock…</div>}
      {limitByStock && shortLines.length > 0 && (
        <div style={{ background: "rgba(251,146,60,0.12)", border: "1px solid rgba(251,146,60,0.35)", borderRadius: 8, padding: "8px 12px", color: "var(--ha-text)", fontSize: 13, marginBottom: 10 }}>
          Con el stock actual no alcanza para {shortLines.length} producto{shortLines.length !== 1 ? "s" : ""}: se recortó la cantidad.
        </div>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {suggestion.lines.map((l) => {
          const qty = quantities[l.productId] ?? 0;
          const price = unitPrice(l.productId, l.lastPrice);
          const avail = available?.[l.productId]?.max;
          const limiter = available?.[l.productId]?.limiter;
          const over = avail !== undefined && qty > avail + 1e-9;
          const noStock = avail !== undefined && avail <= 0;
          return (
            <div
              key={l.productId}
              style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 84px 110px", gap: 10, alignItems: "center", padding: "6px 0", borderBottom: "1px solid var(--ha-border)" }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ color: "var(--ha-text)", fontSize: 14, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{l.name}</div>
                <div style={{ color: "var(--ha-text-3)", fontSize: 11 }}>
                  suele pedir {fmtQty(l.quantity)} ({l.appearances} de {suggestion.ordersAnalyzed}) · {price > 0 ? `${formatCurrency(price)} c/u` : "sin precio"}
                </div>
                {avail !== undefined && (
                  <div style={{ fontSize: 11, color: noStock || over ? "#f87171" : "#4ade80" }}>
                    {noStock ? `Sin stock${limiter ? ` (falta ${limiter})` : ""}` : over ? `Stock insuficiente: alcanza para ${fmtQty(avail)}${limiter ? ` (limita ${limiter})` : ""}` : `Stock para ${fmtQty(avail)}`}
                  </div>
                )}
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                <input
                  className="ha-input"
                  style={{ width: 60, textAlign: "right", padding: "4px 6px", borderColor: over ? "#f87171" : undefined }}
                  inputMode="decimal"
                  value={qty}
                  onChange={(e) => setQty(l.productId, e.target.value)}
                  aria-label={`Cantidad de ${l.name}`}
                />
                <span style={{ color: "var(--ha-text-3)", fontSize: 12 }}>{unitLabel(l.unit)}</span>
              </div>
              <div style={{ textAlign: "right", color: "var(--ha-text)", fontSize: 14 }}>{formatCurrency(qty * price)}</div>
            </div>
          );
        })}
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 10, color: "var(--ha-text)", fontWeight: 700 }}>
        <span>Total estimado ({listType})</span>
        <span>{formatCurrency(total)}</span>
      </div>

      {cadenceText && (
        <div style={{ background: "var(--ha-bg-raised)", border: "1px solid var(--ha-border)", borderRadius: 8, padding: "10px 14px", color: "var(--ha-text-3)", fontSize: 13, marginTop: 12, lineHeight: 1.7 }}>
          {cadenceText}
        </div>
      )}
    </div>
  );
}
