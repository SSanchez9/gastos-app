// Ayudas de presentación compartidas por las pantallas. Son funciones puras: el DOM lo
// pintan las plantillas de Angular.
import { isBuiltInCategoryKey } from "../core/config";
import type {
  BuiltInCategoryKey,
  CategoryColor,
  CategoryKey,
  IsoDate,
  UserCategory,
} from "../core/types";
import { formatDate, formatMonth, getTodayIso } from "./format";

export type Tone = "peach" | "mint" | "lilac" | "sky" | "neutral";

/** Fondo del icono de las categorías de siempre (se mantiene el de antes). */
const BUILT_IN_TONE: Record<BuiltInCategoryKey, Tone> = {
  supermercado: "peach",
  personal: "lilac",
  coche: "sky",
  gasolina: "lilac",
  alquiler: "peach",
  casa: "sky",
  otros: "neutral",
  social: "mint",
};

/** Fondo del icono de las categorías creadas, según su color de gráfico. */
const COLOR_TONE: Record<CategoryColor, Tone> = {
  plum: "lilac",
  orange: "peach",
  green: "mint",
  blue: "sky",
  rose: "peach",
  sky: "sky",
  brick: "peach",
  grey: "neutral",
};

/** Tono del fondo del icono de una categoría. */
export function categoryTone(category: UserCategory): Tone {
  return isBuiltInCategoryKey(category.id)
    ? BUILT_IN_TONE[category.id]
    : COLOR_TONE[category.color];
}

/** Color fijo de una categoría en los gráficos (tokens --cat-* de base.css). */
export function categoryColor(category: UserCategory): string {
  return `var(--cat-${category.color})`;
}

export function capitalize(text: string): string {
  return text.charAt(0).toLocaleUpperCase("es") + text.slice(1);
}

/** "2026-11" → "Noviembre 2026" */
export function monthTitle(month: string): string {
  return capitalize(formatMonth(month).replace(" de ", " "));
}

/** "2026-11" → "noviembre" */
export function monthName(month: string): string {
  return formatMonth(month).split(" de ")[0] ?? formatMonth(month);
}

function isoOffsetFromToday(days: number): IsoDate {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

/** Hoy, Ayer o la fecha corta. */
export function relativeDayLabel(date: IsoDate): string {
  if (date === getTodayIso()) return "Hoy";
  if (date === isoOffsetFromToday(-1)) return "Ayer";
  return formatDate(date);
}

/** Agrupa por fecha (más reciente primero) conservando el orden de entrada. */
export function groupByDay<T extends { date: IsoDate }>(
  items: readonly T[],
): { date: IsoDate; items: T[] }[] {
  const groups = new Map<IsoDate, T[]>();
  for (const item of items) {
    const group = groups.get(item.date);
    if (group) group.push(item);
    else groups.set(item.date, [item]);
  }
  return [...groups.entries()].map(([date, grouped]) => ({ date, items: grouped }));
}

export interface ChartSeries {
  label: string;
  cents: number;
  pct: number;
  color: string;
  savings: boolean;
}

/**
 * Series de los gráficos de reparto: todas las categorías de mayor a menor gasto,
 * cada una con su color, y el ahorro al final.
 */
export function buildSeries(
  expenses: readonly { category: CategoryKey; cents: number; pct: number }[],
  savings: { cents: number; pct: number } | null,
  categoryInfo: (id: CategoryKey) => UserCategory,
): ChartSeries[] {
  const series: ChartSeries[] = [...expenses]
    .sort((a, b) => b.cents - a.cents)
    .map((item) => ({
      label: categoryInfo(item.category).name,
      cents: item.cents,
      pct: item.pct,
      color: categoryColor(categoryInfo(item.category)),
      savings: false,
    }));
  if (savings !== null && savings.cents > 0) {
    series.push({
      label: "Ahorro",
      cents: savings.cents,
      pct: savings.pct,
      color: "var(--savings-color)",
      savings: true,
    });
  }
  return series;
}

/** Signo y cantidad: «+150,00 €» o «−20,00 €». */
export function signedMoneyParts(cents: number): { sign: "+" | "−"; cents: number } {
  return { sign: cents < 0 ? "−" : "+", cents: Math.abs(cents) };
}

/** Une varios textos como en castellano: «a», «a y b», «a, b y c». */
export function joinWithAnd(items: readonly string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} y ${items.at(-1) ?? ""}`;
}

/** «1 gasto», «3 gastos». */
export function plural(count: number, singular: string, pluralForm: string): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}
