import { Injectable, inject } from "@angular/core";
import { StoreService } from "../../core/store.service";
import type { Result, SavingsGoal } from "../../core/types";
import { getTodayIso, isValidIsoDate } from "../../shared/format";

/** Escrituras de Metas de ahorro. */
@Injectable({ providedIn: "root" })
export class GoalsService {
  private readonly store = inject(StoreService);

  addSavingsGoal(
    input: Omit<SavingsGoal, "id" | "savedCents" | "createdAt">,
  ): Promise<Result<null>> {
    const goal: SavingsGoal = {
      ...input,
      id: crypto.randomUUID(),
      savedCents: 0,
      createdAt: Date.now(),
    };
    if (
      !goal.name.trim() ||
      goal.name.length > 60 ||
      !Number.isSafeInteger(goal.targetCents) ||
      goal.targetCents <= 0 ||
      (goal.dueDate !== null && !isValidIsoDate(goal.dueDate))
    ) {
      return Promise.resolve({
        ok: false,
        error: "Revisa el nombre, el importe y la fecha de la meta.",
      });
    }
    return this.store.saveFinancialSettings({
      goals: [...(this.store.state().data.goals ?? []), goal],
    });
  }

  contributeToGoal(id: string, cents: number): Promise<Result<null>> {
    if (!Number.isSafeInteger(cents) || cents <= 0)
      return Promise.resolve({ ok: false, error: "Introduce un importe válido." });
    const now = Date.now();
    const goals = (this.store.state().data.goals ?? []).map((goal) =>
      goal.id === id
        ? {
            ...goal,
            savedCents: goal.savedCents + cents,
            contributions: [
              ...(goal.contributions ?? []),
              {
                id: crypto.randomUUID(),
                amountCents: cents,
                date: getTodayIso(),
                createdAt: now,
              },
            ],
          }
        : goal,
    );
    if (!goals.some((goal) => goal.id === id))
      return Promise.resolve({ ok: false, error: "No encontramos esa meta." });
    return this.store.saveFinancialSettings({ goals });
  }

  deleteSavingsGoal(id: string): Promise<Result<null>> {
    return this.store.saveFinancialSettings({
      goals: (this.store.state().data.goals ?? []).filter((goal) => goal.id !== id),
    });
  }
}
