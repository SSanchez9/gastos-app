import { getState } from "../../core/store";
import type { AppState, Expense } from "../../core/types";
import { expensesOfMonth, filterExpenses, sumCents } from "../../shared/calc";
import { formatDate, formatMoney } from "../../shared/format";
import {
  categoryInfo,
  createCategoryBlob,
  createDayHeading,
  createIcon,
  createMoney,
  dom,
  el,
  groupByDay,
  monthName,
} from "../../shared/ui";
import { onExpenseDeleted, openEditExpense } from "./expense-dialog";
import { deleteExpense } from "./movements.actions";

/** Pinta la pantalla Movimientos del mes elegido. */
export function renderMovements(state: AppState): void {
  const month = state.ui.selectedMonth;
  const spentCents = sumCents(expensesOfMonth(state.data.expenses, month));
  dom.movementsTotal.textContent = formatMoney(spentCents);
  dom.movementsTotalLabel.textContent = `Gastado en ${monthName(month)}`;
  renderExpenseList(state);
}

/** Lápiz y papelera de un movimiento; mountMovements los atiende por data-action. */
function createExpenseActions(expense: Expense): HTMLSpanElement {
  const actions = el("span", "row__actions");
  for (const [action, verb, icon] of [
    ["edit", "Editar", "edit"],
    ["delete", "Eliminar", "trash"],
  ] as const) {
    const button = el(
      "button",
      action === "delete" ? "icon-btn icon-btn--danger" : "icon-btn",
    );
    button.type = "button";
    button.dataset["action"] = action;
    button.dataset["id"] = expense.id;
    button.setAttribute(
      "aria-label",
      `${verb} gasto de ${formatMoney(expense.amountCents)} del ${formatDate(expense.date)}`,
    );
    button.append(createIcon(icon, "icon icon--sm"));
    actions.append(button);
  }
  return actions;
}

function createExpenseRow(expense: Expense): HTMLLIElement {
  const label = categoryInfo(expense.category).name;
  const title = expense.note || label;
  const text = el("span", "row__text");
  text.append(
    el("span", "row__title", title),
    el("span", "row__meta", expense.note ? label : "Sin nota"),
  );
  const row = el("li", "row");
  row.append(
    createCategoryBlob(expense.category),
    text,
    createMoney(expense.amountCents, "row__amount", "−"),
    createExpenseActions(expense),
  );
  return row;
}

function renderExpenseList(state: AppState): void {
  const { selectedMonth, categoryFilter } = state.ui;
  const expenses = filterExpenses(state.data.expenses, selectedMonth, categoryFilter);

  dom.rows.replaceChildren(
    ...groupByDay(expenses).map(([date, items]) => {
      const day = el("section", "day");
      const list = el("ul", "rows");
      list.append(...items.map(createExpenseRow));
      day.append(createDayHeading(date, "h2"), list);
      return day;
    }),
  );
  dom.tableWrap.hidden = expenses.length === 0;
  dom.listEmpty.hidden = expenses.length > 0;
  dom.listEmpty.textContent =
    categoryFilter === "all"
      ? "No hay gastos en este mes."
      : "No hay gastos de esta categoría en este mes.";
}

async function handleDelete(id: string): Promise<void> {
  const result = await deleteExpense(id);
  if (!result.ok) {
    window.alert(result.error);
    return;
  }
  onExpenseDeleted(id);
}

/** Conecta los botones de editar y eliminar de cada movimiento. */
export function mountMovements(): void {
  dom.rows.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLButtonElement>("button[data-action]");
    if (button === null) return;

    const id = button.dataset["id"];
    if (id === undefined) return;
    const expense = getState().data.expenses.find((item) => item.id === id);
    if (expense === undefined) return;

    button.closest("details")?.removeAttribute("open");
    if (button.dataset["action"] === "edit") {
      openEditExpense(expense);
    } else if (button.dataset["action"] === "delete") {
      if (window.confirm("¿Eliminar este gasto? Esta acción no se puede deshacer.")) {
        void handleDelete(id);
      }
    }
  });
}
