import type { AppState } from "../../core/types";
import { dailyBudgetAllowance, expensesOfMonth, sumCents } from "../../shared/calc";
import {
  centsToInputString,
  eurosToCents,
  formatMoney,
  formatPercent,
  getTodayIso,
} from "../../shared/format";
import { getState } from "../../core/store";
import { clearPlannerError, form, input, showPlannerError } from "../../shared/forms";
import { clearMonthlyBudget, setMonthlyBudget } from "./budget.actions";
import { BUDGET_LEVEL_CLASSES, budgetLevel } from "./budget";

let plannerBudgetKey = "";

/** Pinta la pantalla Presupuesto del mes elegido. */
export function renderBudget(state: AppState): void {
  const month = state.ui.selectedMonth;
  const budget = state.data.budgets?.[month] ?? null;
  const spent = sumCents(expensesOfMonth(state.data.expenses, month));
  const budgetKey = `${month}:${budget ?? ""}`;
  const budgetInput = document.getElementById("budget-amount");
  const budgetProgress = document.getElementById("budget-progress");
  const budgetRing = document.getElementById("budget-ring");
  const budgetRingLabel = document.getElementById("budget-ring-label");
  const budgetDaily = document.getElementById("budget-daily");
  const budgetClear = document.getElementById("budget-clear");
  if (budgetInput instanceof HTMLInputElement && budgetKey !== plannerBudgetKey) {
    plannerBudgetKey = budgetKey;
    budgetInput.value = budget === null ? "" : centsToInputString(budget);
  }
  if (budgetProgress) {
    budgetProgress.textContent =
      budget === null
        ? "Aún no has fijado un límite para este mes."
        : `${formatMoney(spent)} gastados de ${formatMoney(budget)}. Te quedan ${formatMoney(Math.max(0, budget - spent))}.`;
  }
  if (budgetRing && budgetRingLabel && budgetDaily) {
    if (budget === null) {
      budgetRing.hidden = true;
      budgetDaily.hidden = true;
    } else {
      const usedPct =
        budget > 0 ? Math.min(100, (spent / budget) * 100) : spent > 0 ? 100 : 0;
      budgetRing.hidden = false;
      budgetRing.style.setProperty("--v", String(usedPct));
      budgetRing.setAttribute("aria-valuenow", String(Math.round(usedPct)));
      budgetRing.setAttribute(
        "aria-valuetext",
        `${formatPercent(usedPct)} del presupuesto utilizado`,
      );
      const level = budgetLevel(spent, budget);
      for (const [key, className] of Object.entries(BUDGET_LEVEL_CLASSES)) {
        budgetRing.classList.toggle(className, key === level);
      }
      budgetRingLabel.textContent = formatPercent(Math.round(usedPct));
      const daily = dailyBudgetAllowance(
        Math.max(0, budget - spent),
        month,
        getTodayIso(),
      );
      budgetDaily.textContent =
        spent >= budget
          ? "Has llegado al límite de este mes."
          : daily === null
            ? ""
            : `Puedes gastar unos ${formatMoney(daily)} al día hasta fin de mes.`;
      budgetDaily.hidden = budgetDaily.textContent === "";
    }
  }
  if (budgetClear instanceof HTMLButtonElement) budgetClear.hidden = budget === null;
}

/** Conecta el formulario del presupuesto. */
export function mountBudget(): void {
  form("budget-form")?.addEventListener("submit", (event) => {
    event.preventDefault();
    clearPlannerError("budget-error");
    const cents = eurosToCents(input("budget-amount")?.value ?? "");
    if (cents === null) {
      showPlannerError(
        "budget-error",
        "Introduce un límite válido, por ejemplo 1.200,00.",
      );
      return;
    }
    void setMonthlyBudget(getState().ui.selectedMonth, cents).then((result) => {
      if (!result.ok) showPlannerError("budget-error", result.error);
    });
  });
  document.getElementById("budget-clear")?.addEventListener("click", () => {
    void clearMonthlyBudget(getState().ui.selectedMonth);
  });
}
