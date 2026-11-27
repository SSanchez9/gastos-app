import { CATEGORY_KEYS } from "../core/config";
import { getMonthKey, shiftMonth } from "./format";
import type {
  AppData,
  CategoryFilter,
  CategoryKey,
  Expense,
  Income,
  IncomeEntry,
  IsoDate,
  MonthKey,
} from "../core/types";

/** Gastos de un mes, en el orden original. */
export function expensesOfMonth(
  expenses: readonly Expense[],
  month: MonthKey,
): Expense[] {
  return expenses.filter((expense) => getMonthKey(expense.date) === month);
}

/** Suma de importes en céntimos. */
export function sumCents(expenses: readonly Expense[]): number {
  return expenses.reduce((total, expense) => total + expense.amountCents, 0);
}

/**
 * Gastos de un mes (y opcionalmente de una categoría), del más reciente al más antiguo.
 * Devuelve un array nuevo: no modifica el original.
 */
export function filterExpenses(
  expenses: readonly Expense[],
  month: MonthKey,
  filter: CategoryFilter,
): Expense[] {
  return expensesOfMonth(expenses, month)
    .filter((expense) => filter === "all" || expense.category === filter)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
}

/**
 * Reparte 100 % entre valores no negativos con un decimal, de forma que la suma
 * sea exactamente 100,0 (método del mayor resto). Si el total es 0, todo es 0.
 */
export function percentagesOfTotal(values: readonly number[]): number[] {
  const total = values.reduce((sum, value) => sum + value, 0);
  if (total <= 0) return values.map(() => 0);

  // Trabajamos en décimas de porcentaje (total = 1000) con enteros, sin decimales flotantes.
  const scaled = values.map((value, index) => {
    const numerator = value * 1000;
    const remainder = numerator % total;
    return { index, floor: (numerator - remainder) / total, remainder };
  });

  const result = scaled.map((item) => item.floor);
  let missing = 1000 - result.reduce((sum, tenths) => sum + tenths, 0);

  const byRemainder = [...scaled].sort(
    (a, b) => b.remainder - a.remainder || a.index - b.index,
  );
  for (const item of byRemainder) {
    if (missing <= 0) break;
    result[item.index] = (result[item.index] ?? 0) + 1;
    missing -= 1;
  }

  return result.map((tenths) => tenths / 10);
}

export interface CategoryTotal {
  category: CategoryKey;
  cents: number;
  /** Porcentaje sobre el total gastado del mes (un decimal). */
  pct: number;
}

/** Orden estable para empates: las de siempre primero, en su orden; luego las creadas. */
function categoryOrder(category: CategoryKey): number {
  const index = (CATEGORY_KEYS as readonly string[]).indexOf(category);
  return index < 0 ? CATEGORY_KEYS.length : index;
}

/** Total por categoría del mes, de mayor a menor. Solo categorías con gasto. */
export function totalsByCategory(
  expenses: readonly Expense[],
  month: MonthKey,
): CategoryTotal[] {
  const totals = new Map<CategoryKey, number>();
  for (const expense of expensesOfMonth(expenses, month)) {
    totals.set(
      expense.category,
      (totals.get(expense.category) ?? 0) + expense.amountCents,
    );
  }

  const entries = [...totals.entries()].sort(
    (a, b) => b[1] - a[1] || categoryOrder(a[0]) - categoryOrder(b[0]),
  );
  const percentages = percentagesOfTotal(entries.map(([, cents]) => cents));

  return entries.map(([category, cents], index) => ({
    category,
    cents,
    pct: percentages[index] ?? 0,
  }));
}

export interface CategoryIncomeShare extends CategoryTotal {
  /** Porcentaje del ingreso mensual destinado a esta categoría; null si no hay ingreso. */
  incomePct: number | null;
}

export function categoryIncomeShares(
  expenses: readonly Expense[],
  month: MonthKey,
  incomeCents: number | null,
): CategoryIncomeShare[] {
  return totalsByCategory(expenses, month).map((item) => ({
    ...item,
    incomePct:
      incomeCents === null || incomeCents <= 0 ? null : (item.cents / incomeCents) * 100,
  }));
}

export interface MonthlyExpenseTotal {
  month: MonthKey;
  cents: number;
}

/** Totales reales de los seis meses que terminan en el mes seleccionado. */
export function lastSixMonthsExpenseTotals(
  expenses: readonly Expense[],
  month: MonthKey,
): MonthlyExpenseTotal[] {
  return Array.from({ length: 6 }, (_, index) => {
    const currentMonth = shiftMonth(month, index - 5);
    return {
      month: currentMonth,
      cents: sumCents(expensesOfMonth(expenses, currentMonth)),
    };
  });
}

export interface MonthlySavingsTotal {
  month: MonthKey;
  spentCents: number;
  /** null cuando no hay sueldo registrado; negativo cuando el gasto supera el sueldo. */
  savedCents: number | null;
}

/** Gasto y ahorro neto de los seis meses que terminan en el mes seleccionado. */
export function lastSixMonthsSavingsTotals(
  data: AppData,
  month: MonthKey,
): MonthlySavingsTotal[] {
  return lastSixMonthsExpenseTotals(data.expenses, month).map((total) => {
    const incomeCents = getIncomeForMonth(data, total.month);
    return {
      month: total.month,
      spentCents: total.cents,
      savedCents: incomeCents === null ? null : incomeCents - total.cents,
    };
  });
}

export interface MonthComparison {
  previousMonth: MonthKey;
  currentCents: number;
  previousCents: number;
  /** Positivo si se gasta más que el mes anterior. */
  diffCents: number;
  /** Variación porcentual; null si el mes anterior no tiene gastos. */
  diffPct: number | null;
}

export function compareWithPreviousMonth(
  expenses: readonly Expense[],
  month: MonthKey,
): MonthComparison {
  const previousMonth = shiftMonth(month, -1);
  const currentCents = sumCents(expensesOfMonth(expenses, month));
  const previousCents = sumCents(expensesOfMonth(expenses, previousMonth));
  const diffCents = currentCents - previousCents;

  return {
    previousMonth,
    currentCents,
    previousCents,
    diffCents,
    diffPct: previousCents > 0 ? (diffCents / previousCents) * 100 : null,
  };
}

export interface PreviousIncome {
  month: MonthKey;
  cents: number;
}

/**
 * Sueldo registrado más reciente de un mes anterior al indicado (aunque haya huecos).
 * Devuelve null si no hay ninguno.
 */
export function getPreviousIncome(
  income: Income,
  month: MonthKey,
): PreviousIncome | null {
  let best: PreviousIncome | null = null;
  for (const [key, cents] of Object.entries(income.byMonth)) {
    // Las claves "YYYY-MM" se ordenan correctamente como texto.
    if (key < month && (best === null || key > best.month)) {
      best = { month: key, cents };
    }
  }
  return best;
}

export interface SavingsSummary {
  /** null si el mes no tiene sueldo registrado. */
  incomeCents: number | null;
  spentCents: number;
  /** null si no hay sueldo; negativo si hay déficit. */
  savedCents: number | null;
  /** Porcentaje sobre el sueldo; null si no hay sueldo. */
  savingsPct: number | null;
  isDeficit: boolean;
}

export function getIncomeForMonth(
  data: AppData,
  month: MonthKey,
  entries: readonly IncomeEntry[] = data.incomeEntries ?? [],
): number | null {
  const migrated = (data.migratedIncomeMonths ?? []).includes(month);
  const legacy = migrated ? 0 : (data.income.byMonth[month] ?? 0);
  const titled = entries
    .filter((entry) => entry.date.slice(0, 7) === month)
    .reduce((total, entry) => total + entry.amountCents, 0);
  const total = legacy + titled;
  return total > 0 ? total : null;
}

export function createLegacyIncomeMigration(
  data: AppData,
  month: MonthKey,
  timestamp: number,
): Pick<AppData, "incomeEntries" | "migratedIncomeMonths"> | null {
  const amountCents = data.income.byMonth[month];
  if (amountCents === undefined || (data.migratedIncomeMonths ?? []).includes(month))
    return null;
  const id = `legacy-income:${month}`;
  const entry: IncomeEntry = {
    id,
    title: "Sueldo importado",
    amountCents,
    date: `${month}-01`,
    createdAt: timestamp,
    updatedAt: timestamp,
    legacySourceMonth: month,
  };
  return {
    incomeEntries: [
      ...(data.incomeEntries ?? []).filter((item) => item.id !== id),
      entry,
    ],
    migratedIncomeMonths: [...(data.migratedIncomeMonths ?? []), month],
  };
}

export function getSavingsSummary(data: AppData, month: MonthKey): SavingsSummary {
  const spentCents = sumCents(expensesOfMonth(data.expenses, month));
  const incomeCents = getIncomeForMonth(data, month);

  if (incomeCents === null) {
    return {
      incomeCents: null,
      spentCents,
      savedCents: null,
      savingsPct: null,
      isDeficit: false,
    };
  }

  const savedCents = incomeCents - spentCents;
  return {
    incomeCents,
    spentCents,
    savedCents,
    savingsPct: (savedCents / incomeCents) * 100,
    isDeficit: savedCents < 0,
  };
}

export type ChartKind = "income" | "deficit" | "no-income" | "empty";

export interface ChartSlice {
  key: CategoryKey | "ahorro";
  cents: number;
  /** Porcentaje sobre el total del gráfico (un decimal). */
  pct: number;
}

export interface ChartData {
  kind: ChartKind;
  /** Importe que representa el 100 % del gráfico. */
  totalCents: number;
  slices: ChartSlice[];
}

/**
 * Datos del gráfico circular de un mes. Con sueldo suficiente, el 100 % es el sueldo
 * y el ahorro es una porción más. Si no hay sueldo o hay déficit, el 100 % es lo gastado.
 */
export function getChartData(data: AppData, month: MonthKey): ChartData {
  const categoryTotals = totalsByCategory(data.expenses, month);
  const spentCents = categoryTotals.reduce((sum, item) => sum + item.cents, 0);
  const incomeCents = getIncomeForMonth(data, month);

  if (incomeCents !== null && incomeCents >= spentCents) {
    const savedCents = incomeCents - spentCents;
    const parts: { key: CategoryKey | "ahorro"; cents: number }[] = categoryTotals.map(
      (item) => ({ key: item.category, cents: item.cents }),
    );
    if (savedCents > 0) parts.push({ key: "ahorro", cents: savedCents });

    const percentages = percentagesOfTotal(parts.map((part) => part.cents));
    return {
      kind: "income",
      totalCents: incomeCents,
      slices: parts.map((part, index) => ({ ...part, pct: percentages[index] ?? 0 })),
    };
  }

  if (spentCents === 0) {
    return { kind: "empty", totalCents: 0, slices: [] };
  }

  return {
    kind: incomeCents === null ? "no-income" : "deficit",
    totalCents: spentCents,
    slices: categoryTotals.map((item) => ({
      key: item.category,
      cents: item.cents,
      pct: item.pct,
    })),
  };
}

/**
 * Lo que queda por gastar cada día hasta fin de mes, contando hoy. Solo tiene
 * sentido en el mes en curso y si queda presupuesto; en otro caso, null.
 */
export function dailyBudgetAllowance(
  remainingCents: number,
  month: MonthKey,
  today: IsoDate,
): number | null {
  if (getMonthKey(today) !== month || remainingCents <= 0) return null;
  const lastDay = new Date(
    Number(month.slice(0, 4)),
    Number(month.slice(5, 7)),
    0,
  ).getDate();
  const daysLeft = lastDay - Number(today.slice(8, 10)) + 1;
  return Math.floor(remainingCents / daysLeft);
}
