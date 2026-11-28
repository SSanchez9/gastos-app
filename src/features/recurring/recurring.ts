import type { AppState, IsoDate, RecurringExpense } from "../../core/types";

/** El gasto fijo ya se ha registrado en ese mes (por la marca o por el movimiento creado). */
export function isRegisteredIn(
  state: AppState,
  template: RecurringExpense,
  month: string,
): boolean {
  return (
    template.lastRunMonth === month ||
    state.data.expenses.some(
      (expense) =>
        expense.recurringId === template.id && expense.recurringMonth === month,
    )
  );
}

/** Fecha de cargo de un gasto fijo en un mes (si el mes es más corto, su último día). */
export function dueDateOf(month: string, dayOfMonth: number): IsoDate {
  const year = Number(month.slice(0, 4));
  const monthNumber = Number(month.slice(5, 7));
  const lastDay = new Date(year, monthNumber, 0).getDate();
  return `${month}-${String(Math.min(dayOfMonth, lastDay)).padStart(2, "0")}`;
}
