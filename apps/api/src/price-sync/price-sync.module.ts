import { Module } from "@nestjs/common";
import { PriceModule } from "../price/price.module";
import { PriceSyncService } from "./price-sync.service";

@Module({
  imports: [PriceModule],
  providers: [PriceSyncService],
  exports: [PriceSyncService],
})
export class PriceSyncModule {}
