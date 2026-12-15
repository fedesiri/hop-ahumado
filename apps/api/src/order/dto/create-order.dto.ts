import { Type } from "class-transformer";
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";
import { PRICE_LIST_TYPES, type PriceListType } from "../../common/price-list-type";
import { CreateOrderItemDto } from "./create-order-item.dto";

export class CreateOrderDto {
  @IsOptional()
  @IsUUID("4", { message: "customerId debe ser un UUID válido" })
  customerId?: string;

  @IsOptional()
  @IsUUID("4", { message: "userId debe ser un UUID válido" })
  userId?: string;

  @IsOptional()
  @IsDateString()
  deliveryDate?: string;

  /** De dónde se descuenta el stock (si no se envía, ubicación por defecto). */
  @IsOptional()
  @IsUUID("4", { message: "fulfillmentLocationId debe ser un UUID válido" })
  fulfillmentLocationId?: string;

  @IsNumber()
  @Min(0, { message: "El total debe ser mayor o igual a 0" })
  total: number;

  /**
   * Lista de precios usada al armar el pedido. Si se envía, el servidor valida total y líneas
   * (incl. promo en combos regalo cuando el subtotal umbral supera el configurado en código).
   */
  @IsOptional()
  @IsIn(PRICE_LIST_TYPES, { message: `priceListType debe ser una de: ${PRICE_LIST_TYPES.join(", ")}` })
  priceListType?: PriceListType;

  @IsOptional()
  @IsString()
  @MaxLength(2000, { message: "El comentario no puede superar los 2000 caracteres" })
  comment?: string;

  @IsOptional()
  @IsBoolean()
  isConsignment?: boolean;

  /**
   * Precio acordado con el cliente (agregados, redondeo, descuento). Si es true, el servidor no exige que
   * los precios de línea coincidan con la lista: solo que la suma de ítems sea igual al total.
   * No se guarda; la lista de precios de referencia sigue en `priceListType`.
   */
  @IsOptional()
  @IsBoolean()
  customPricing?: boolean;

  @IsArray()
  @ArrayMinSize(1, { message: "La orden debe tener al menos un ítem" })
  @ValidateNested({ each: true })
  @Type(() => CreateOrderItemDto)
  items: CreateOrderItemDto[];
}
