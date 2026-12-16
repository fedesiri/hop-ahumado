import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsIn,
  IsString,
  IsUUID,
  MaxLength,
  Max,
  Min,
  ValidateNested,
} from "class-validator";
import { PRICE_LIST_TYPES, type PriceListType } from "../../common/price-list-type";
import { QuoteExtraDto } from "./quote-extra.dto";
import { QuoteItemDto } from "./quote-item.dto";

export class CreateQuoteDto {
  @IsUUID("4", { message: "businessLineId debe ser un UUID válido" })
  businessLineId: string;

  @IsOptional()
  @IsUUID("4", { message: "customerId debe ser un UUID válido" })
  customerId?: string;

  @IsOptional()
  @IsString()
  clientName?: string;

  @IsOptional()
  @IsDateString()
  eventDate?: string;

  @IsOptional()
  @IsString()
  saleType?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  peopleCount?: number;

  /** Canal de venta del presupuesto: define el precio de carta de cada producto. */
  @IsOptional()
  @IsIn(PRICE_LIST_TYPES, { message: `channel debe ser uno de: ${PRICE_LIST_TYPES.join(", ")}` })
  channel?: PriceListType;

  /** Recargo sobre el precio de carta del canal, como fracción (0.15 = +15%). */
  @IsOptional()
  @IsNumber()
  @Min(-1)
  @Max(5)
  extraPct?: number;

  /** Descuento como fracción; negativo = recargo. */
  @IsOptional()
  @IsNumber()
  @Min(-1, { message: "discountPct debe ser una fracción entre -1 y 1 (negativo = recargo)" })
  @Max(1, { message: "discountPct debe ser una fracción entre -1 y 1 (negativo = recargo)" })
  discountPct?: number;

  /** Agregados del paso 3 (transporte, salsas, tabla de regalo, personal, horas, otros). */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(40)
  @ValidateNested({ each: true })
  @Type(() => QuoteExtraDto)
  extras?: QuoteExtraDto[];

  /** Cantidades manuales de packaging por regla: { [reglaId]: cantidad }. Sin clave = automático. */
  @IsOptional()
  @IsObject()
  packagingManual?: Record<string, number>;

  @IsOptional()
  @IsIn(["EVENTO"], { message: "docType debe ser: EVENTO" })
  docType?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  menuName?: string;

  /** Total que se muestra al cliente en lugar del calculado. null/0 = usar el calculado. */
  @IsOptional()
  @IsNumber()
  @Min(0)
  totalOverride?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(365)
  validityDays?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1, { message: "depositPct debe expresarse como fracción entre 0 y 1" })
  depositPct?: number;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  infoLines?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => QuoteItemDto)
  items: QuoteItemDto[];
}
