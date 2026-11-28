import { isCategoryKey } from "../../core/config";
import type { AppState, RecurringExpense } from "../../core/types";
import { sumCents } from "../../shared/calc";
import {
  centsToInputString,
  eurosToCents,
  formatDate,
  formatMoney,
  formatMonth,
  getTodayIso,
  shiftMonth,
} from "../../shared/format";
import { clearPlannerError, form, input, showPlannerError } from "../../shared/forms";
import {
  categoryInfo,
  createCategoryBlob,
  createIcon,
  createMoney,
  createOption,
  createStatusPill,
  el,
  getCategoryList,
  monthTitle,
} from "../../shared/ui";
import { dueDateOf, isRegisteredIn } from "./recurring";
import {
  addRecurringExpense,
  deleteRecurringExpense,
  registerRecurringExpense,
  updateRecurringExpense,
} from "./recurring.actions";

/** Pinta la pantalla Gastos fijos del mes elegido. */
export function renderRecurring(state: AppState): void {
  const recurringMonthLabel = document.getElementById("recurring-month-label");
  if (recurringMonthLabel)
    recurringMonthLabel.textContent = monthTitle(state.ui.selectedMonth);
  renderRecurringTimeline(state);
}

function renderRecurringTimeline(state: AppState): void {
  const month = state.ui.selectedMonth;
  const recurringList = document.getElementById("recurring-list");
  const recurringEmpty = document.getElementById("recurring-empty");
  const recurring = state.data.recurring ?? [];
  const today = getTodayIso();
  const todayMonth = today.slice(0, 7);
  const todayDay = Number(today.slice(8, 10));
  const unregisteredActive = recurring.filter(
    (template) => template.active && !isRegisteredIn(state, template, month),
  );
  const pendingCharge =
    month === todayMonth
      ? unregisteredActive
          .filter((template) => template.dayOfMonth <= todayDay)
          .sort((a, b) => a.dayOfMonth - b.dayOfMonth)[0]
      : undefined;
  const upcomingCharge = unregisteredActive
    .filter(
      (template) =>
        month > todayMonth || (month === todayMonth && template.dayOfMonth > todayDay),
    )
    .sort((a, b) => a.dayOfMonth - b.dayOfMonth)[0];
  const activeRecurring = recurring.filter((template) => template.active);
  const recurringTotal = activeRecurring.reduce(
    (total, template) => total + template.amountCents,
    0,
  );
  const registeredExpenses = state.data.expenses.filter(
    (expense) =>
      expense.recurringMonth === month ||
      (expense.date.slice(0, 7) === month && expense.note.startsWith("Pago fijo: ")),
  );
  const recurringTotalLabel = document.getElementById("recurring-total-month");
  const recurringRegisteredLabel = document.getElementById("recurring-registered-month");
  const recurringNextLabel = document.getElementById("recurring-next-charge");
  if (recurringTotalLabel) recurringTotalLabel.textContent = formatMoney(recurringTotal);
  if (recurringRegisteredLabel)
    recurringRegisteredLabel.textContent = formatMoney(sumCents(registeredExpenses));
  if (recurringNextLabel) {
    recurringNextLabel.textContent = upcomingCharge
      ? formatDate(dueDateOf(month, upcomingCharge.dayOfMonth))
      : pendingCharge
        ? `Pendiente: ${formatDate(dueDateOf(month, pendingCharge.dayOfMonth))}`
        : "Nada pendiente";
    recurringNextLabel.title = recurringNextLabel.textContent;
  }
  if (!(recurringList instanceof HTMLOListElement)) return;

  const ordered = [...recurring].sort(
    (a, b) => a.dayOfMonth - b.dayOfMonth || a.name.localeCompare(b.name, "es"),
  );
  const rows: HTMLLIElement[] = [];
  let todayAdded = false;
  const appendToday = (): void => {
    const remaining = unregisteredActive.filter(
      (item) => item.dayOfMonth > todayDay,
    ).length;
    const row = el("li", "tl tl--today");
    const badge = el("span", "tl__day tl__day--today", String(todayDay));
    badge.setAttribute("aria-hidden", "true");
    const text = el("p", "tl__text");
    text.append(
      el("strong", "", "Hoy. "),
      remaining === 0
        ? "No quedan cargos este mes."
        : `${remaining === 1 ? "Queda 1 cargo" : `Quedan ${remaining} cargos`} este mes.`,
    );
    row.append(badge, text);
    rows.push(row);
    todayAdded = true;
  };
  for (const template of ordered) {
    if (month === todayMonth && !todayAdded && template.dayOfMonth > todayDay)
      appendToday();
    rows.push(createRecurringRow(state, template, month, todayMonth, todayDay));
  }
  if (month === todayMonth && ordered.length > 0 && !todayAdded) appendToday();

  // Anticipa lo que se registrará el mes siguiente.
  if (month >= todayMonth && activeRecurring.length > 0) {
    const nextMonth = shiftMonth(month, 1);
    const firstDay = Math.min(...activeRecurring.map((item) => item.dayOfMonth));
    const row = el("li", "tl tl--next");
    const badge = el("span", "tl__day tl__day--next", String(firstDay));
    badge.setAttribute("aria-hidden", "true");
    const text = el("p", "tl__text");
    text.append(
      `En ${formatMonth(nextMonth)} se registrarán ${activeRecurring.length} ${activeRecurring.length === 1 ? "gasto fijo" : "gastos fijos"}, `,
      createMoney(recurringTotal, ""),
      ".",
    );
    row.append(badge, text);
    rows.push(row);
  }
  recurringList.replaceChildren(...rows);
  if (recurringEmpty) recurringEmpty.hidden = recurring.length > 0;
}

function createRecurringRow(
  state: AppState,
  template: RecurringExpense,
  month: string,
  todayMonth: string,
  todayDay: number,
): HTMLLIElement {
  const row = el("li", "tl");
  const dayBadge = el("span", "tl__day", String(template.dayOfMonth));
  dayBadge.setAttribute("aria-hidden", "true");
  const card = el("article", "tl__card recurring-card");
  const recordedExpense = state.data.expenses.find(
    (expense) => expense.recurringId === template.id && expense.recurringMonth === month,
  );
  const registered =
    isRegisteredIn(state, template, month) || recordedExpense !== undefined;
  const dueLabel = formatDate(dueDateOf(month, template.dayOfMonth));
  const status = !template.active
    ? createStatusPill("paused", "Pausado")
    : registered
      ? createStatusPill(
          "ok",
          recordedExpense
            ? `Registrado el ${formatDate(recordedExpense.date)}`
            : "Registrado este mes",
        )
      : month === todayMonth && template.dayOfMonth <= todayDay
        ? createStatusPill("pending", `Pendiente: ${dueLabel}`)
        : createStatusPill("soon", `Próximo: ${dueLabel}`);

  const menuButton = (
    action: string,
    label: string,
    ariaLabel: string,
    danger = false,
  ): HTMLButtonElement => {
    const button = el(
      "button",
      danger ? "row-menu__item row-menu__item--danger" : "row-menu__item",
      label,
    );
    button.type = "button";
    button.setAttribute("aria-label", ariaLabel);
    button.dataset["action"] = action;
    button.dataset["id"] = template.id;
    return button;
  };
  const run = menuButton(
    "recurring-run",
    "Registrar este mes",
    `Registrar ${template.name} este mes`,
  );
  run.disabled = !template.active || registered;
  const edit = menuButton("recurring-edit", "Editar", `Editar ${template.name}`);
  const toggle = menuButton(
    "recurring-toggle",
    template.active ? "Pausar" : "Activar",
    `${template.active ? "Pausar" : "Activar"} ${template.name}`,
  );
  toggle.dataset["active"] = String(!template.active);
  const remove = menuButton(
    "recurring-delete",
    "Eliminar",
    `Eliminar ${template.name}`,
    true,
  );
  const menu = el("details", "recurring-menu row-menu");
  const menuToggle = el("summary", "icon-btn row-menu__toggle");
  menuToggle.setAttribute("aria-label", `Opciones de ${template.name}`);
  menuToggle.append(createIcon("more"));
  const menuItems = el("div", "row-menu__items");
  menuItems.append(run, edit, toggle, remove);
  menu.append(menuToggle, menuItems);

  const text = el("div", "row__text");
  text.append(
    el("h3", "row__title", template.name),
    el(
      "p",
      "row__meta",
      `${categoryInfo(template.category).name}, día ${template.dayOfMonth}`,
    ),
  );
  const view = el("div", "recurring-card__view");
  view.append(
    createCategoryBlob(template.category),
    text,
    status,
    createMoney(template.amountCents, "row__amount"),
    menu,
  );

  const editForm = el("div", "recurring-edit-form");
  editForm.hidden = true;
  editForm.setAttribute("role", "group");
  editForm.setAttribute("aria-label", `Editar gasto fijo ${template.name}`);
  const createEditField = (
    field: "name" | "amount" | "day",
    labelText: string,
    value: string,
    type: string,
  ): HTMLInputElement => {
    const fieldWrap = el("div", "field");
    const input = el("input", "field__input");
    input.type = type;
    input.value = value;
    input.required = true;
    input.dataset["recurringField"] = field;
    input.id = `recurring-${field}-${template.id}`;
    if (field === "name") input.maxLength = 60;
    if (field === "amount") input.inputMode = "decimal";
    if (field === "day") {
      input.min = "1";
      input.max = "28";
    }
    const label = el("label", "field__label", labelText);
    label.htmlFor = input.id;
    fieldWrap.append(label, input);
    editForm.append(fieldWrap);
    return input;
  };
  createEditField("name", "Título", template.name, "text");
  createEditField(
    "amount",
    "Importe (€)",
    centsToInputString(template.amountCents),
    "text",
  );
  const editCategoryWrap = el("div", "field");
  const editCategory = el("select", "field__input");
  editCategory.dataset["recurringField"] = "category";
  editCategory.id = `recurring-category-${template.id}`;
  editCategory.replaceChildren(
    // Las de la lista y, si ya no está en ella, la que tiene ahora el gasto fijo.
    ...(getCategoryList().some((category) => category.id === template.category)
      ? getCategoryList()
      : [...getCategoryList(), categoryInfo(template.category)]
    ).map((category) => {
      const option = createOption(category.id, category.name);
      option.selected = category.id === template.category;
      return option;
    }),
  );
  const editCategoryLabel = el("label", "field__label", "Categoría");
  editCategoryLabel.htmlFor = editCategory.id;
  editCategoryWrap.append(editCategoryLabel, editCategory);
  editForm.append(editCategoryWrap);
  createEditField("day", "Día del mes", String(template.dayOfMonth), "number");
  const editError = el("p", "form__error recurring-edit-form__error");
  editError.setAttribute("role", "alert");
  editError.dataset["recurringError"] = "true";
  editError.hidden = true;
  editForm.append(editError);
  const editActions = el("div", "button-group recurring-edit-form__actions");
  const save = el("button", "button button--small", "Guardar cambios");
  save.type = "button";
  save.dataset["action"] = "recurring-save";
  save.dataset["id"] = template.id;
  const cancel = el("button", "button button--ghost button--small", "Cancelar");
  cancel.type = "button";
  cancel.dataset["action"] = "recurring-cancel";
  cancel.dataset["id"] = template.id;
  editActions.append(save, cancel);
  editForm.append(editActions);
  card.append(view, editForm);
  row.append(dayBadge, card);
  return row;
}

/** Conecta el formulario de gastos fijos y las acciones de cada uno. */
export function mountRecurring(): void {
  const recurringCategory = document.getElementById("recurring-category");

  const recurringAddToggle = document.getElementById("recurring-add-toggle");
  const recurringForm = form("recurring-form");
  if (recurringAddToggle instanceof HTMLButtonElement && recurringForm) {
    recurringAddToggle.addEventListener("click", () => {
      const opening = recurringForm.hidden;
      recurringForm.hidden = !opening;
      recurringAddToggle.setAttribute("aria-expanded", String(opening));
      if (opening) input("recurring-name")?.focus();
    });
  }

  recurringForm?.addEventListener("submit", (event) => {
    event.preventDefault();
    clearPlannerError("recurring-error");
    const name = input("recurring-name")?.value.trim() ?? "";
    const cents = eurosToCents(input("recurring-amount")?.value ?? "");
    const dayOfMonth = Number(input("recurring-day")?.value);
    const categoryValue =
      recurringCategory instanceof HTMLSelectElement ? recurringCategory.value : "";
    if (
      !name ||
      cents === null ||
      !Number.isInteger(dayOfMonth) ||
      dayOfMonth < 1 ||
      dayOfMonth > 28 ||
      !isCategoryKey(categoryValue)
    ) {
      showPlannerError(
        "recurring-error",
        "Revisa el nombre, el importe, la categoría y el día (1–28).",
      );
      return;
    }
    const result = addRecurringExpense({
      name,
      amountCents: cents,
      category: categoryValue,
      dayOfMonth,
    });
    void result.then((saved) => {
      if (!saved.ok) showPlannerError("recurring-error", saved.error);
      else {
        recurringForm.reset();
        recurringForm.hidden = true;
        recurringAddToggle?.setAttribute("aria-expanded", "false");
      }
    });
  });

  document.getElementById("recurring-list")?.addEventListener("click", async (event) => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLButtonElement>("button[data-action]");
    const id = button?.dataset["id"];
    if (!button || !id) return;
    const action = button.dataset["action"];
    if (action === "recurring-edit") {
      const card = button.closest<HTMLElement>(".recurring-card");
      const view = card?.querySelector<HTMLElement>(".recurring-card__view");
      const editForm = card?.querySelector<HTMLElement>(".recurring-edit-form");
      const name = editForm?.querySelector<HTMLInputElement>(
        '[data-recurring-field="name"]',
      );
      if (!view || !editForm) return;
      view.hidden = true;
      editForm.hidden = false;
      card?.querySelector(".recurring-menu[open]")?.removeAttribute("open");
      name?.focus();
      return;
    }
    if (action === "recurring-cancel") {
      const card = button.closest<HTMLElement>(".recurring-card");
      const view = card?.querySelector<HTMLElement>(".recurring-card__view");
      const editForm = card?.querySelector<HTMLElement>(".recurring-edit-form");
      if (view && editForm) {
        editForm.hidden = true;
        view.hidden = false;
        card?.querySelector<HTMLButtonElement>('[data-action="recurring-edit"]')?.focus();
      }
      return;
    }
    if (action === "recurring-save") {
      const card = button.closest<HTMLElement>(".recurring-card");
      const editForm = card?.querySelector<HTMLElement>(".recurring-edit-form");
      const name = editForm?.querySelector<HTMLInputElement>(
        '[data-recurring-field="name"]',
      );
      const amount = editForm?.querySelector<HTMLInputElement>(
        '[data-recurring-field="amount"]',
      );
      const day = editForm?.querySelector<HTMLInputElement>(
        '[data-recurring-field="day"]',
      );
      const category = editForm?.querySelector<HTMLSelectElement>(
        '[data-recurring-field="category"]',
      );
      const error = editForm?.querySelector<HTMLParagraphElement>(
        "[data-recurring-error]",
      );
      if (!editForm || !name || !amount || !day || !category || !error) return;
      const amountCents = eurosToCents(amount.value);
      const dayOfMonth = Number(day.value);
      if (
        !name.value.trim() ||
        amountCents === null ||
        !Number.isInteger(dayOfMonth) ||
        dayOfMonth < 1 ||
        dayOfMonth > 28 ||
        !isCategoryKey(category.value)
      ) {
        error.textContent = "Revisa el título, el importe, la categoría y el día (1–28).";
        error.hidden = false;
        return;
      }
      error.hidden = true;
      const result = await updateRecurringExpense(id, {
        name: name.value,
        amountCents,
        category: category.value,
        dayOfMonth,
      });
      if (!result.ok) {
        error.textContent = result.error;
        error.hidden = false;
      }
      return;
    }
    const operation =
      action === "recurring-run"
        ? registerRecurringExpense(id)
        : action === "recurring-toggle"
          ? updateRecurringExpense(id, {
              active: button.dataset["active"] === "true",
            })
          : action === "recurring-delete"
            ? deleteRecurringExpense(id)
            : null;
    if (operation)
      void operation.then((result) => {
        if (!result.ok) window.alert(result.error);
      });
  });
}
