import { Type } from "class-transformer";
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from "class-validator";

export class GetDistributorSuggestedOrderQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1, { message: "literTargetBoxes debe ser al menos 1" })
  @Max(1000, { message: "literTargetBoxes no puede superar 1000" })
  /** Cajas objetivo de inventario (12 u/caja) para cervezas de litro. */
  literTargetBoxes?: number = 5;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1, { message: "halfLiterTargetBoxes debe ser al menos 1" })
  @Max(1000, { message: "halfLiterTargetBoxes no puede superar 1000" })
  /** Cajas objetivo de inventario (12 u/caja) para cervezas de medio litro. */
  halfLiterTargetBoxes?: number = 6;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1, { message: "unitsPerBox debe ser al menos 1" })
  @Max(1000, { message: "unitsPerBox no puede superar 1000" })
  /** Unidades por caja al pedir al distribuidor. */
  unitsPerBox?: number = 12;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  /** Nombre de categoría a considerar (insensible a mayúsculas). */
  categoryName?: string = "Cerveza";

  @IsOptional()
  @IsIn(["targets", "sales"], { message: "mode debe ser targets o sales" })
  /** "targets": mismo objetivo para todos los estilos. "sales": concentra el pedido en los estilos más vendidos. */
  mode?: "targets" | "sales" = "targets";

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(7, { message: "salesDays debe ser al menos 7" })
  @Max(365, { message: "salesDays no puede superar 365" })
  /** Ventana de historial de pedidos (días hacia atrás) para el modo "sales". */
  salesDays?: number = 90;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(50, { message: "salesCoveragePct debe ser al menos 50" })
  @Max(100, { message: "salesCoveragePct no puede superar 100" })
  /** Modo "sales": se piden los estilos que juntos explican este % de las ventas del formato. */
  salesCoveragePct?: number = 80;
}
