import { IsIn, IsNumber, IsOptional, IsString, MaxLength, Min } from "class-validator";
import { EXTRA_KINDS, type ExtraKind } from "../quote-calc";

export class QuoteExtraDto {
  @IsIn(EXTRA_KINDS as unknown as string[], { message: `kind debe ser uno de: ${EXTRA_KINDS.join(", ")}` })
  kind: ExtraKind;

  /** Nombre del concepto; si no se envía se usa el estándar del tipo (obligatorio para "Otros" en pantalla). */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  concept?: string;

  @IsNumber()
  @Min(0)
  quantity: number;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  unit?: string;

  /** Costo unitario. En horas, si no se envía se usa la tarifa operativa por hora. */
  @IsOptional()
  @IsNumber()
  @Min(0)
  unitCost?: number;

  /** Precio manual por unidad. Sin valor = se cobra al costo. */
  @IsOptional()
  @IsNumber()
  @Min(0)
  manualPrice?: number;
}
