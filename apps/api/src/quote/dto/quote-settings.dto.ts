import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";
import { PACKAGING_DRIVERS, type PackagingDriver } from "../quote-calc";

export class ProductMetricDto {
  @IsUUID("4")
  productId: string;

  @IsNumber()
  @Min(0)
  meatKg: number;

  @IsNumber()
  @Min(0)
  figazzas: number;

  @IsNumber()
  @Min(0)
  sauces: number;

  @IsBoolean()
  isSandwich: boolean;

  @IsBoolean()
  isEmpanada: boolean;
}

export class PackagingDriverDto {
  @IsIn(PACKAGING_DRIVERS as unknown as string[])
  driver: PackagingDriver;

  @IsNumber()
  @Min(1)
  perUnits: number;
}

export class PackagingComponentDto {
  @IsOptional()
  @IsUUID("4")
  productId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  label?: string | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  fixedCost?: number | null;
}

export class PackagingRuleDto {
  @IsString()
  @MaxLength(60)
  id: string;

  @IsString()
  @MaxLength(200)
  name: string;

  @IsString()
  @MaxLength(40)
  unit: string;

  @IsArray()
  @ArrayMaxSize(6)
  @ValidateNested({ each: true })
  @Type(() => PackagingDriverDto)
  drivers: PackagingDriverDto[];

  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => PackagingComponentDto)
  components: PackagingComponentDto[];
}

export class ReferenceTierDto {
  @IsNumber()
  @Min(1)
  upToPeople: number;

  @IsNumber()
  @Min(0)
  meatKg: number;

  @IsNumber()
  @Min(0)
  empanadas: number;

  @IsNumber()
  @Min(0)
  figazzas: number;

  @IsNumber()
  @Min(0)
  sauces: number;

  @IsNumber()
  @Min(0)
  profitPct: number;
}

export class UpdateQuoteSettingsDto {
  @IsUUID("4")
  businessLineId: string;

  @IsArray()
  @ArrayMaxSize(300)
  @ValidateNested({ each: true })
  @Type(() => ProductMetricDto)
  productMetrics: ProductMetricDto[];

  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => PackagingRuleDto)
  packagingRules: PackagingRuleDto[];

  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => ReferenceTierDto)
  tiers: ReferenceTierDto[];
}
