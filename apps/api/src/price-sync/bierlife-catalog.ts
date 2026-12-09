/**
 * Lectura del catálogo público de Bierlife (https://bierlifemayorista.netlify.app/).
 * La web carga sus precios de una planilla de Google publicada como CSV, así que leemos
 * esa misma planilla en vez de scrapear el HTML.
 */

export const DEFAULT_CATALOG_CSV_URL =
  "https://docs.google.com/spreadsheets/d/e/2PACX-1vRCRVzaSkLouMhcFSkZMq7JxRcDcFYmiRH0YPy2fVni1uS3MOMAzUfVlySkOg60-PZlC-wZ11XiimtV/pub?gid=561970596&single=true&output=csv";

export type CatalogRow = {
  id: string;
  name: string;
  size: string;
  price: number;
  active: boolean;
};

/** " $1.490,00" -> 1490 ; "1850" -> 1850 ; inválido -> NaN */
export function parseArsPrice(raw: string): number {
  const s = raw.replace(/[^\d.,-]/g, "");
  if (!s) return NaN;
  const normalized = s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s.replace(/\./g, "");
  return parseFloat(normalized);
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') inQuotes = false;
      else cell += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

export function parseCatalog(csv: string): CatalogRow[] {
  const rows = parseCsv(csv);
  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => h.trim().toLowerCase());
  const idx = (name: string) => headers.indexOf(name);
  const iId = idx("id");
  const iName = idx("nombre");
  const iSize = idx("tamaño");
  const iPrice = idx("precio");
  const iActive = idx("activo");
  if ([iId, iName, iSize, iPrice].some((i) => i < 0)) {
    throw new Error("La planilla de Bierlife no tiene las columnas esperadas (id, nombre, tamaño, precio)");
  }
  const out: CatalogRow[] = [];
  for (const r of rows.slice(1)) {
    const id = (r[iId] ?? "").trim();
    if (!id) continue;
    out.push({
      id,
      name: (r[iName] ?? "").trim(),
      size: (r[iSize] ?? "").trim(),
      price: parseArsPrice(r[iPrice] ?? ""),
      active: (r[iActive] ?? "si").trim().toLowerCase() === "si",
    });
  }
  return out;
}

export async function fetchCatalog(url: string): Promise<CatalogRow[]> {
  const res = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`No se pudo leer el catálogo de Bierlife (HTTP ${res.status})`);
  return parseCatalog(await res.text());
}

// ---------- Matching por nombre + tamaño ----------

export function normalizeText(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export type SizeKey = "500ml" | "1l" | "lata" | null;

function detectSize(norm: string): { base: string; size: SizeKey } {
  let size: SizeKey = null;
  let base = norm;
  const patterns: Array<[RegExp, SizeKey]> = [
    [/\b(500\s*ml|1\/2\s*(l|lt|lts)?)(?![\w/])/, "500ml"],
    [/\b(1\s*(l|lt|lts|litro|litros)|1000\s*ml)\b/, "1l"],
    [/\b(lata|latas)\b/, "lata"],
  ];
  for (const [re, key] of patterns) {
    if (re.test(base)) {
      size = key;
      base = base.replace(re, " ");
      break;
    }
  }
  // "Golden x 1/2L" -> "golden": sacamos el "x" suelto y aplicamos alias de nombres distintos entre la web y el sistema.
  base = base.replace(/\bx\b/g, " ").replace(/\s+/g, " ").trim();
  return { base: NAME_ALIASES[base] ?? base, size };
}

/** Nombres que la web y el sistema escriben distinto (clave: nombre normalizado, sin tamaño). */
const NAME_ALIASES: Record<string, string> = {
  "ipa whisk": "ipa whisky",
  "ipa wisky": "ipa whisky",
  "porter ferne": "porter fernet",
  maracuya: "honey maracuya",
};

/** Clave de una fila de la planilla: nombre normalizado + tamaño. */
export function catalogKey(row: Pick<CatalogRow, "name" | "size">): { base: string; size: SizeKey } {
  const base = detectSize(normalizeText(row.name)).base;
  return { base, size: detectSize(normalizeText(row.size)).size };
}

/** Clave de un producto del sistema (el tamaño puede venir dentro del nombre o no venir). */
export function productKey(name: string): { base: string; size: SizeKey } {
  return detectSize(normalizeText(name));
}
