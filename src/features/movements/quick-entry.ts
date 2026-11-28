import { guessCategoryFromText } from "../../core/categories";
import type { CategoryKey, UserCategory } from "../../core/types";

/** Lo que la entrada rápida ha entendido de un texto. */
export interface QuickEntry {
  amount: string;
  words: string;
  category: CategoryKey;
  date: string;
}

/** Interpreta textos como «12 café» o «45 supermercado ayer». */
export function parseQuickEntry(
  raw: string,
  categories: readonly UserCategory[],
): QuickEntry | null {
  const amountMatch = raw.match(/(?:^|\s)(\d+(?:[.,]\d{1,2})?)(?:\s|€|$)/);
  const amount = amountMatch?.[1];
  if (!amountMatch || amount === undefined) return null;
  const words = raw
    .replace(amountMatch[0], " ")
    .replace(/\b(?:hoy|ayer)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  const category = guessCategoryFromText(raw, categories);
  if (category === null) return null;
  const date = new Date();
  if (/\bayer\b/i.test(raw)) date.setDate(date.getDate() - 1);
  return {
    amount: amount.replace(".", ","),
    words,
    category,
    date: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`,
  };
}
