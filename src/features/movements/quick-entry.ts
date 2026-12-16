import {
  guessCategoryFromText,
  matchCategoryByName,
  normalizeName,
} from "../../core/categories";
import type { CategoryKey, Expense, UserCategory } from "../../core/types";
import { centsToInputString, eurosToCents } from "../../shared/format";

/** Lo que la entrada rápida ha entendido de un texto. */
export interface QuickEntry {
  amount: string;
  words: string;
  category: CategoryKey;
  date: string;
}

/** Un ingreso escrito en la entrada rápida («1500 nómina»). */
export interface QuickIncome {
  amount: string;
  title: string;
  date: string;
}

/** Lo que pasa al formulario completo desde la entrada rápida. */
export interface QuickEntryDraft {
  amount: string;
  note: string;
  category: CategoryKey | null;
  date: string | null;
}

/**
 * La categoría que la persona ha usado antes con la misma nota («café» → Social):
 * la más repetida y, si empatan, la más reciente. Solo cuenta categorías que siguen
 * en su lista.
 */
export function guessCategoryFromHistory(
  words: string,
  history: readonly Expense[],
  categories: readonly UserCategory[],
): CategoryKey | null {
  const target = normalizeName(words).replace(/\s+/g, " ");
  if (target === "") return null;
  const available = new Set(categories.map((category) => category.id));
  const tally = new Map<CategoryKey, { count: number; latest: string }>();
  for (const expense of history) {
    if (!available.has(expense.category)) continue;
    if (normalizeName(expense.note).replace(/\s+/g, " ") !== target) continue;
    const latest = `${expense.date}|${String(expense.createdAt).padStart(15, "0")}`;
    const entry = tally.get(expense.category);
    if (entry === undefined) {
      tally.set(expense.category, { count: 1, latest });
    } else {
      entry.count += 1;
      if (latest > entry.latest) entry.latest = latest;
    }
  }
  let best: CategoryKey | null = null;
  let bestEntry: { count: number; latest: string } | null = null;
  for (const [category, entry] of tally) {
    if (
      bestEntry === null ||
      entry.count > bestEntry.count ||
      (entry.count === bestEntry.count && entry.latest > bestEntry.latest)
    ) {
      best = category;
      bestEntry = entry;
    }
  }
  return best;
}

/** Hoy, o ayer si el texto lo dice, como fecha ISO local. */
function dateFromText(raw: string): string {
  const date = new Date();
  if (/\bayer\b/i.test(raw)) date.setDate(date.getDate() - 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/** Palabras que convierten lo escrito en un ingreso (ya sin acentos). */
const INCOME_WORDS = /\b(?:ingresos?|nominas?)\b/;

/**
 * Interpreta un ingreso: «1500 nómina», «ingreso 20 regalo ayer» o un «+» delante
 * («+50 devolución»). Devuelve null si nada dice que sea un ingreso o no hay importe.
 * «Ingreso» solo sirve de aviso: se quita del título si hay algo más escrito.
 */
export function parseQuickIncome(raw: string): QuickIncome | null {
  if (!/^\s*\+/.test(raw) && !INCOME_WORDS.test(normalizeName(raw))) return null;
  const text = raw.replace(/^\s*\+\s*/, "");
  const match = /(?:^|\s)(\d[\d.,]*)\s*€?(?=\s|$)/.exec(text);
  const amountCents = eurosToCents(match?.[1] ?? "");
  if (match === null || amountCents === null || amountCents <= 0) return null;
  const words = text
    .replace(match[0], " ")
    .replace(/\b(?:hoy|ayer)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  const title = words
    .replace(/(?:^|\s)ingresos?(?:\s+de)?(?=\s|$)/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  return {
    amount: centsToInputString(amountCents),
    title: title || "Ingreso",
    date: dateFromText(raw),
  };
}

/**
 * Interpreta textos como «12 café» o «45 supermercado ayer». La categoría sale, por
 * orden, del nombre escrito, de lo que se apuntó antes con esa nota, de las palabras
 * habituales y, si no, de «Otros».
 */
export function parseQuickEntry(
  raw: string,
  categories: readonly UserCategory[],
  history: readonly Expense[] = [],
): QuickEntry | null {
  const amountMatch = raw.match(/(?:^|\s)(\d+(?:[.,]\d{1,2})?)(?:\s|€|$)/);
  const amount = amountMatch?.[1];
  if (!amountMatch || amount === undefined) return null;
  const words = raw
    .replace(amountMatch[0], " ")
    .replace(/\b(?:hoy|ayer)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  const category =
    matchCategoryByName(raw, categories) ??
    guessCategoryFromHistory(words, history, categories) ??
    guessCategoryFromText(raw, categories);
  if (category === null) return null;
  return {
    amount: amount.replace(".", ","),
    words,
    category,
    date: dateFromText(raw),
  };
}

/**
 * Lo escrito en la entrada rápida, listo para el formulario completo. Si no hay
 * importe, el texto pasa entero a la nota para no perderlo.
 */
export function quickEntryDraft(
  raw: string,
  categories: readonly UserCategory[],
  history: readonly Expense[] = [],
): QuickEntryDraft | null {
  const text = raw.trim();
  if (text === "") return null;
  const parsed = parseQuickEntry(text, categories, history);
  if (parsed !== null) {
    return {
      amount: parsed.amount,
      note: parsed.words,
      category: parsed.category,
      date: parsed.date,
    };
  }
  return { amount: "", note: text, category: null, date: null };
}
