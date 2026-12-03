/** Nivel del presupuesto según lo que queda, para colorear su anillo. */
export type BudgetLevel = "ok" | "low" | "danger" | "over";

/**
 * Decide el nivel a partir de lo gastado y el límite (en céntimos):
 * - "ok": queda el 75 % o más.
 * - "low": queda entre el 25 % y el 75 %.
 * - "danger": queda menos del 25 %.
 * - "over": se ha gastado el límite entero o más.
 */
export function budgetLevel(spentCents: number, budgetCents: number): BudgetLevel {
  if (budgetCents <= 0) return spentCents > 0 ? "over" : "ok";
  if (spentCents >= budgetCents) return "over";
  const remaining = (budgetCents - spentCents) / budgetCents;
  if (remaining >= 0.75) return "ok";
  if (remaining >= 0.25) return "low";
  return "danger";
}

/** Clases CSS del anillo para cada nivel. */
export const BUDGET_LEVEL_CLASSES: Record<BudgetLevel, string> = {
  ok: "ring--ok",
  low: "ring--low",
  danger: "ring--danger",
  over: "ring--over",
};
