import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
} from "@angular/core";
import { FormControl, ReactiveFormsModule } from "@angular/forms";
import { RouterLink } from "@angular/router";
import { StoreService } from "../../core/store.service";
import { dailyBudgetAllowance, expensesOfMonth, sumCents } from "../../shared/calc";
import {
  centsToInputString,
  eurosToCents,
  formatMoney,
  formatPercent,
  getTodayIso,
} from "../../shared/format";
import { PctPipe } from "../../shared/format.pipes";
import { IconComponent } from "../../shared/icon.component";
import { BudgetService } from "./budget.service";
import { BUDGET_LEVEL_CLASSES, budgetLevel } from "./budget";

/** Pantalla Presupuesto del mes elegido. */
@Component({
  selector: "section[appBudget]",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, IconComponent, PctPipe],
  host: { class: "app-screen", "aria-labelledby": "budget-title" },
  templateUrl: "./budget.component.html",
})
export class BudgetComponent {
  private readonly store = inject(StoreService);
  private readonly budgetService = inject(BudgetService);

  protected readonly budget = computed(
    () => this.store.data().budgets?.[this.store.month()] ?? null,
  );
  private readonly spent = computed(() =>
    sumCents(expensesOfMonth(this.store.data().expenses, this.store.month())),
  );

  protected readonly progress = computed(() => {
    const budget = this.budget();
    const spent = this.spent();
    return budget === null
      ? "Aún no has fijado un límite para este mes."
      : `${formatMoney(spent)} gastados de ${formatMoney(budget)}. Te quedan ${formatMoney(Math.max(0, budget - spent))}.`;
  });

  protected readonly ring = computed(() => {
    const budget = this.budget();
    if (budget === null) return null;
    const spent = this.spent();
    const usedPct =
      budget > 0 ? Math.min(100, (spent / budget) * 100) : spent > 0 ? 100 : 0;
    const daily = dailyBudgetAllowance(
      Math.max(0, budget - spent),
      this.store.month(),
      getTodayIso(),
    );
    return {
      usedPct,
      rounded: Math.round(usedPct),
      valueText: `${formatPercent(usedPct)} del presupuesto utilizado`,
      levelClass: BUDGET_LEVEL_CLASSES[budgetLevel(spent, budget)],
      daily:
        spent >= budget
          ? "Has llegado al límite de este mes."
          : daily === null
            ? ""
            : `Puedes gastar unos ${formatMoney(daily)} al día hasta fin de mes.`,
    };
  });

  protected readonly amount = new FormControl("", { nonNullable: true });
  protected readonly error = signal("");

  constructor() {
    // El campo muestra el límite guardado del mes; se rellena al cambiar de mes o de
    // límite, no en cada cambio de datos, para no pisar lo que se está escribiendo.
    effect(() => {
      const budget = this.budget();
      this.amount.setValue(budget === null ? "" : centsToInputString(budget));
    });
  }

  protected async save(): Promise<void> {
    this.error.set("");
    const cents = eurosToCents(this.amount.value);
    if (cents === null) {
      this.error.set("Introduce un límite válido, por ejemplo 1.200,00.");
      return;
    }
    const result = await this.budgetService.setMonthlyBudget(this.store.month(), cents);
    if (!result.ok) this.error.set(result.error);
  }

  protected clear(): void {
    void this.budgetService.clearMonthlyBudget(this.store.month());
  }
}
