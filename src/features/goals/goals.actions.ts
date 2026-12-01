import { getState, saveFinancialSettings } from "../../core/store";
import type { Result, SavingsGoal } from "../../core/types";
import { getTodayIso, isValidIsoDate } from "../../shared/format";

export function addSavingsGoal(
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
  return saveFinancialSettings({ goals: [...(getState().data.goals ?? []), goal] });
}

export function contributeToGoal(id: string, cents: number): Promise<Result<null>> {
  if (!Number.isSafeInteger(cents) || cents <= 0)
    return Promise.resolve({ ok: false, error: "Introduce un importe válido." });
  const now = Date.now();
  const goals = (getState().data.goals ?? []).map((goal) =>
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
  return saveFinancialSettings({ goals });
}

export function deleteSavingsGoal(id: string): Promise<Result<null>> {
  return saveFinancialSettings({
    goals: (getState().data.goals ?? []).filter((goal) => goal.id !== id),
  });
}
