import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { StoreService } from "../../core/store.service";
import type { CategoryFilter, Expense } from "../../core/types";
import { CategoryBlobComponent } from "../../shared/blob.component";
import { expensesOfMonth, filterExpenses, sumCents } from "../../shared/calc";
import { formatDate, formatMoney } from "../../shared/format";
import { DayHeadingPipe, MoneyPipe } from "../../shared/format.pipes";
import { IconComponent } from "../../shared/icon.component";
import { closeRowMenu } from "../../shared/row-menus";
import { ToastService } from "../../shared/toast.service";
import { groupByDay, monthName } from "../../shared/ui";
import { ExpenseDialogService } from "./expense-dialog.service";
import { MovementsService } from "./movements.service";

/** Pantalla Movimientos: lista del mes agrupada por día, con filtro por categoría. */
@Component({
  selector: "section[appMovements]",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, CategoryBlobComponent, MoneyPipe, DayHeadingPipe],
  host: { class: "app-screen", "aria-labelledby": "list-title" },
  templateUrl: "./movements.component.html",
})
export class MovementsComponent {
  protected readonly store = inject(StoreService);
  private readonly movementsService = inject(MovementsService);
  private readonly toasts = inject(ToastService);
  private readonly expenseDialog = inject(ExpenseDialogService);

  protected readonly filters = computed(() => [
    { id: "all" as CategoryFilter, name: "Todas" },
    ...this.store.categories(),
  ]);
  protected readonly spentLabel = computed(
    () => `Gastado en ${monthName(this.store.month())}`,
  );
  protected readonly spentCents = computed(() =>
    sumCents(expensesOfMonth(this.store.data().expenses, this.store.month())),
  );
  protected readonly days = computed(() =>
    groupByDay(
      filterExpenses(
        this.store.data().expenses,
        this.store.month(),
        this.store.categoryFilter(),
      ),
    ),
  );

  protected setFilter(filter: CategoryFilter): void {
    this.store.setCategoryFilter(filter);
  }

  /** Descripción para los nombres accesibles del menú «⋯» de cada movimiento. */
  protected describe(expense: Expense): string {
    return `gasto de ${formatMoney(expense.amountCents)} del ${formatDate(expense.date)}`;
  }

  protected edit(event: Event, expense: Expense): void {
    closeRowMenu(event);
    this.expenseDialog.openEdit(expense);
  }

  /** Borra sin preguntar y ofrece «Deshacer» durante unos segundos. */
  protected async remove(event: Event, expense: Expense): Promise<void> {
    closeRowMenu(event);
    const result = await this.movementsService.deleteExpense(expense.id);
    if (!result.ok) {
      this.toasts.show(result.error);
      return;
    }
    this.expenseDialog.onExpenseDeleted(expense.id);
    this.toasts.show("Movimiento eliminado.", {
      label: "Deshacer",
      onClick: () => void this.restore(expense),
    });
  }

  private async restore(expense: Expense): Promise<void> {
    const result = await this.movementsService.restoreExpense(expense);
    this.toasts.show(result.ok ? "Movimiento recuperado." : result.error);
  }

  protected openNew(event: Event): void {
    event.preventDefault();
    this.expenseDialog.openNew();
  }
}
