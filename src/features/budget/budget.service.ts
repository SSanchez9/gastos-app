import { Injectable, inject } from "@angular/core";
import { StoreService } from "../../core/store.service";
import type { MonthKey, Result } from "../../core/types";
import { isValidMonthKey } from "../../shared/format";

/** Escrituras de Presupuestos: el presupuesto de cada mes. */
@Injectable({ providedIn: "root" })
export class BudgetService {
  private readonly store = inject(StoreService);

  setMonthlyBudget(month: MonthKey, cents: number): Promise<Result<null>> {
    if (!isValidMonthKey(month) || !Number.isSafeInteger(cents) || cents <= 0) {
      return Promise.resolve({
        ok: false,
        error: "Introduce un presupuesto mensual válido.",
      });
    }
    return this.store.saveFinancialSettings({
      budgets: { ...(this.store.state().data.budgets ?? {}), [month]: cents },
    });
  }

  clearMonthlyBudget(month: MonthKey): Promise<Result<null>> {
    const budgets = { ...(this.store.state().data.budgets ?? {}) };
    delete budgets[month];
    return this.store.saveFinancialSettings({ budgets });
  }
}
