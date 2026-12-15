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
  ValidateIf,
  ValidateNested,
} from "class-validator";
import { PRICE_LIST_TYPES, type PriceListType } from "../../common/price-list-type";
import { CreateOrderItemDto } from "./create-order-item.dto";

export class UpdateOrderDto {
  @IsOptional()
  @ValidateIf((o: UpdateOrderDto) => o.customerId != null)
  @IsUUID("4", { message: "customerId debe ser un UUID válido" })
  customerId?: string | null;

  @IsOptional()
  @ValidateIf((o: UpdateOrderDto) => o.userId != null)
  @IsUUID("4", { message: "userId debe ser un UUID válido" })
  userId?: string | null;

  @IsOptional()
  @IsDateString()
  deliveryDate?: string;

  @IsOptional()
  @ValidateIf((o: UpdateOrderDto) => o.deliveredAt !== null && o.deliveredAt !== undefined)
  @IsDateString()
  deliveredAt?: string | null;

  /** Al reemplazar ítems, opcionalmente cambia la ubicación de cumplimiento del pedido. */
  @IsOptional()
  @IsUUID("4", { message: "fulfillmentLocationId debe ser un UUID válido" })
  fulfillmentLocationId?: string;

  /** Si se envían ítems, deben ir junto con total (reemplazo completo de líneas + ajuste de stock). */
  @IsOptional()
  @ValidateIf((o: UpdateOrderDto) => o.items != null)
  @IsNumber()
  @Min(0, { message: "El total debe ser mayor o igual a 0" })
  total?: number;

  @IsOptional()
  @ValidateIf((o: UpdateOrderDto) => o.items != null)
  @IsArray()
  @ArrayMinSize(1, { message: "La orden debe tener al menos un ítem" })
  @ValidateNested({ each: true })
  @Type(() => CreateOrderItemDto)
  items?: CreateOrderItemDto[];

  /** Lista usada al armar el pedido; se puede enviar solo o junto con ítems. */
  @IsOptional()
  @IsIn(PRICE_LIST_TYPES, { message: `priceListType debe ser una de: ${PRICE_LIST_TYPES.join(", ")}` })
  priceListType?: PriceListType;

  @IsOptional()
  @IsString()
  @MaxLength(2000, { message: "El comentario no puede superar los 2000 caracteres" })
  comment?: string;

  /**
   * Precio acordado con el cliente (agregados, redondeo, descuento). Si es true, el servidor no exige que
   * los precios de línea coincidan con la lista: solo que la suma de ítems sea igual al total.
   * No se guarda; la lista de precios de referencia sigue en `priceListType`.
   */
  @IsOptional()
  @IsBoolean()
  customPricing?: boolean;
}
