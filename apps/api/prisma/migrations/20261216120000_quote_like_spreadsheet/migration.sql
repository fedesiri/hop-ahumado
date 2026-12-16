-- Presupuestos: mismo cálculo que el Excel (canal, % extra, costos, agregados, packaging, ganancia).

ALTER TABLE "Quote" ADD COLUMN "channel" TEXT NOT NULL DEFAULT 'catering',
ADD COLUMN "extraPct" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN "packagingManual" JSONB NOT NULL DEFAULT '{}';

ALTER TABLE "QuoteItem" ADD COLUMN "manualPrice" DECIMAL(65,30),
ADD COLUMN "unitCost" DECIMAL(65,30) NOT NULL DEFAULT 0,
ADD COLUMN "commissionPct" DOUBLE PRECISION NOT NULL DEFAULT 0;

-- Los presupuestos ya hechos conservan sus precios: se tratan como precio manual.
UPDATE "QuoteItem" SET "manualPrice" = "unitPrice";

CREATE TABLE "QuoteExtra" (
    "id" TEXT NOT NULL,
    "quoteId" TEXT NOT NULL,
    "section" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "concept" TEXT NOT NULL,
    "quantity" DOUBLE PRECISION NOT NULL,
    "unit" TEXT NOT NULL DEFAULT 'unidad',
    "unitCost" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "unitPrice" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "manualPrice" DECIMAL(65,30),
    "ruleId" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "QuoteExtra_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "QuoteExtra_quoteId_idx" ON "QuoteExtra"("quoteId");
ALTER TABLE "QuoteExtra" ADD CONSTRAINT "QuoteExtra_quoteId_fkey" FOREIGN KEY ("quoteId") REFERENCES "Quote"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Los 5 agregados viejos pasan a ser líneas (mismo importe, cobrado al costo) para no cambiar totales.
INSERT INTO "QuoteExtra" ("id", "quoteId", "section", "kind", "concept", "quantity", "unit", "unitCost", "unitPrice", "sortOrder")
SELECT gen_random_uuid()::text, "id", 'AGREGADO', 'TRANSPORTE', 'Transporte', 1, 'viaje', "extraTransport", "extraTransport", 0 FROM "Quote" WHERE "extraTransport" > 0
UNION ALL
SELECT gen_random_uuid()::text, "id", 'AGREGADO', 'OTROS', 'Packaging adicional', 1, 'unidad', "extraPackaging", "extraPackaging", 10 FROM "Quote" WHERE "extraPackaging" > 0
UNION ALL
SELECT gen_random_uuid()::text, "id", 'AGREGADO', 'PERSONAL', 'Personal adicional', 1, 'hs', "extraStaff", "extraStaff", 3 FROM "Quote" WHERE "extraStaff" > 0
UNION ALL
SELECT gen_random_uuid()::text, "id", 'AGREGADO', 'HORAS_EXTRA', 'Horas extra', 1, 'hs-hombre', "extraOvertime", "extraOvertime", 4 FROM "Quote" WHERE "extraOvertime" > 0
UNION ALL
SELECT gen_random_uuid()::text, "id", 'AGREGADO', 'OTROS', 'Otros cargos', 1, 'unidad', "extraOther", "extraOther", 11 FROM "Quote" WHERE "extraOther" > 0;

ALTER TABLE "Quote" DROP COLUMN "extraTransport",
DROP COLUMN "extraPackaging",
DROP COLUMN "extraStaff",
DROP COLUMN "extraOvertime",
DROP COLUMN "extraOther";

CREATE TABLE "QuoteSettings" (
    "id" TEXT NOT NULL,
    "businessLineId" TEXT NOT NULL,
    "productMetrics" JSONB NOT NULL DEFAULT '[]',
    "packagingRules" JSONB NOT NULL DEFAULT '[]',
    "tiers" JSONB NOT NULL DEFAULT '[]',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "QuoteSettings_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "QuoteSettings_businessLineId_key" ON "QuoteSettings"("businessLineId");
ALTER TABLE "QuoteSettings" ADD CONSTRAINT "QuoteSettings_businessLineId_fkey" FOREIGN KEY ("businessLineId") REFERENCES "BusinessLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "QuoteItem" ADD COLUMN "sortOrder" INTEGER NOT NULL DEFAULT 0;
