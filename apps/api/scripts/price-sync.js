/**
 * Corre el sync de precios Bierlife a mano.
 *   node scripts/price-sync.js            -> SIMULACRO (solo lee, no escribe, no notifica)
 *   node scripts/price-sync.js --apply    -> aplica cambios y notifica (notificación + email)
 *   --force                               -> permite aplicar aunque cambie más del 50% de los productos
 * Requiere haber compilado antes (`pnpm build`) y tener DATABASE_URL en .env.
 */
require("dotenv/config");
const { NestFactory } = require("@nestjs/core");
const { AppModule } = require("../dist/app.module");
const { PriceSyncService } = require("../dist/price-sync/price-sync.service");

(async () => {
  const apply = process.argv.includes("--apply");
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ["error", "warn"] });
  try {
    const report = await app.get(PriceSyncService).run({ dryRun: !apply, notify: apply, force: process.argv.includes("--force") });
    console.log(JSON.stringify(report, null, 2));
  } finally {
    await app.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
