import { getState, saveFinancialSettings } from "../../core/state";
import type { MonthKey, Result } from "../../core/types";
import { isValidMonthKey } from "../../shared/format";

export function setMonthlyBudget(month: MonthKey, cents: number): Promise<Result<null>> {
  if (!isValidMonthKey(month) || !Number.isSafeInteger(cents) || cents <= 0) {
    return Promise.resolve({
      ok: false,
      error: "Introduce un presupuesto mensual válido.",
    });
  }
  return saveFinancialSettings({
    budgets: { ...(getState().data.budgets ?? {}), [month]: cents },
  });
}

export function clearMonthlyBudget(month: MonthKey): Promise<Result<null>> {
  const budgets = { ...(getState().data.budgets ?? {}) };
  delete budgets[month];
  return saveFinancialSettings({ budgets });
}
