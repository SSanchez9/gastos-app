// Diálogo «Añadir movimiento»: entrada rápida, formulario completo y edición.
import { getCategories, guessCategoryFromText } from "../../core/categories";
import { isCategoryKey } from "../../core/config";
import { getState, setCategoryFilter, setSelectedMonth } from "../../core/store";
import type { CategoryKey, Expense, IsoDate, NewExpense, Result } from "../../core/types";
import {
  centsToInputString,
  eurosToCents,
  formatMoney,
  getMonthKey,
  getTodayIso,
} from "../../shared/format";
import {
  categoryInfo,
  createIcon,
  dom,
  el,
  relativeDayLabel,
  showToast,
  syncCategoryPicker,
} from "../../shared/ui";
import type { ExpenseLink } from "./expense-link";
import { addExpense, updateExpense } from "./movements.actions";
import { parseQuickEntry, quickEntryDraft } from "./quick-entry";

function showExpenseSavedToast(expense: Expense, edited: boolean): void {
  showToast(
    edited
      ? "Cambios guardados."
      : `Movimiento añadido: ${formatMoney(expense.amountCents)} en ${categoryInfo(expense.category).name}.`,
  );
}

function showFormError(message: string): void {
  dom.formError.textContent = message;
  dom.formError.hidden = false;
}

function clearFormError(): void {
  dom.formError.textContent = "";
  dom.formError.hidden = true;
}

/** Lee el formulario. La validación completa la repiten las acciones. */
function readExpenseForm(): Result<NewExpense> {
  const amountCents = eurosToCents(dom.amount.value);
  if (amountCents === null) {
    return { ok: false, error: "Introduce un importe válido, por ejemplo 12,50." };
  }
  const category = dom.category.value;
  if (!isCategoryKey(category)) {
    return { ok: false, error: "Elige una categoría." };
  }
  return {
    ok: true,
    value: {
      amountCents,
      category,
      date: dom.date.value,
      note: dom.note.value,
      ...(dom.wallet.value ? { walletId: dom.wallet.value } : {}),
    },
  };
}

function setEditMode(editing: boolean): void {
  dom.formTitle.textContent = editing ? "Editar movimiento" : "Añadir movimiento";
  dom.submit.textContent = editing ? "Guardar cambios" : "Añadir";
  dom.cancel.hidden = !editing;
  dom.quickEntryPanel.hidden = editing;
  dom.form.hidden = !editing;
  dom.completeExpense.setAttribute("aria-expanded", String(editing));
}

function selectCategory(category: CategoryKey): void {
  dom.categoryPicker
    .querySelector<HTMLButtonElement>(`[data-category="${category}"]`)
    ?.click();
}

/** Pasa al formulario completo lo que ya se había escrito en la entrada rápida. */
function carryQuickEntryToForm(): void {
  const { data } = getState();
  const draft = quickEntryDraft(dom.quickEntry.value, getCategories(data), data.expenses);
  if (draft === null) return;
  dom.amount.value = draft.amount;
  dom.note.value = draft.note;
  if (draft.category !== null) selectCategory(draft.category);
  if (draft.date !== null) dom.date.value = draft.date;
}

function showCompleteExpenseForm(): void {
  dom.quickEntryPanel.hidden = true;
  dom.form.hidden = false;
  dom.completeExpense.setAttribute("aria-expanded", "true");
  dom.amount.focus();
}

/** Carga un gasto en el formulario para editarlo. */
function fillForm(expense: Expense): void {
  dom.amount.value = centsToInputString(expense.amountCents);
  dom.date.value = expense.date;
  dom.category.value = expense.category;
  syncCategoryPicker();
  dom.note.value = expense.note;
  dom.wallet.value = expense.walletId ?? "";
  clearFormError();
  dom.amount.focus();
}

/**
 * Vacía el formulario. Con keepContext se conservan fecha y categoría,
 * útil para anotar varios gastos seguidos.
 */
function resetForm(options: { keepContext: boolean }): void {
  dom.amount.value = "";
  dom.note.value = "";
  if (!options.keepContext) {
    dom.date.value = getTodayIso();
    dom.category.selectedIndex = 0;
  }
  syncCategoryPicker();
  clearFormError();
  dom.amount.focus();
}

interface QuickEntryPreview {
  amountCents: number;
  category: CategoryKey;
  date: IsoDate;
}

/** Muestra lo que la entrada rápida ha entendido antes de guardar. */
function renderQuickEntryPreview(preview: QuickEntryPreview | null): void {
  if (preview === null) {
    dom.quickEntryPreview.replaceChildren();
    dom.quickEntryPreview.hidden = true;
    return;
  }
  const chip = (icon: string, text: string): HTMLLIElement => {
    const item = el("li", "pill pill--surface");
    item.append(createIcon(icon, "icon icon--sm"), el("span", "", text));
    return item;
  };
  dom.quickEntryPreview.replaceChildren(
    chip("wallet", formatMoney(preview.amountCents)),
    chip(categoryInfo(preview.category).icon, categoryInfo(preview.category).name),
    chip("calendar", relativeDayLabel(preview.date)),
  );
  dom.quickEntryPreview.hidden = false;
}

let editingId: string | null = null;

function cancelEditing(closeDialog = true): void {
  editingId = null;
  setEditMode(false);
  resetForm({ keepContext: false });
  const dialog = document.getElementById("expense-dialog");
  if (closeDialog && dialog instanceof HTMLDialogElement && dialog.open) dialog.close();
}

const expenseDialog = document.getElementById("expense-dialog");

// ---------- Formulario de gastos ----------

async function handleExpenseSubmit(): Promise<void> {
  const input = readExpenseForm();
  if (!input.ok) {
    showFormError(input.error);
    return;
  }

  const idBeingEdited = editingId;
  dom.submit.disabled = true;
  const result =
    idBeingEdited === null
      ? await addExpense(input.value)
      : await updateExpense(idBeingEdited, input.value);
  dom.submit.disabled = false;

  if (!result.ok) {
    showFormError(result.error);
    return;
  }

  // Muestra el mes y la categoría del gasto guardado para que se vea en la lista.
  setSelectedMonth(getMonthKey(result.value.date));
  const { categoryFilter } = getState().ui;
  if (categoryFilter !== "all" && categoryFilter !== result.value.category) {
    setCategoryFilter("all");
  }

  showExpenseSavedToast(result.value, idBeingEdited !== null);
  if (idBeingEdited !== null) {
    cancelEditing();
  } else {
    resetForm({ keepContext: true });
    if (expenseDialog instanceof HTMLDialogElement && expenseDialog.open)
      expenseDialog.close();
  }
}

/** Abre el diálogo vacío para añadir un movimiento nuevo. */
export function openNewExpense(): void {
  const dialog = document.getElementById("expense-dialog");
  if (dialog instanceof HTMLDialogElement && !dialog.open) {
    editingId = null;
    setEditMode(false);
    dom.quickEntry.value = "";
    renderQuickEntryPreview(null);
    dialog.showModal();
  }
}

/** Cierra el diálogo (sin guardar) si está abierto. */
export function closeExpenseDialog(): void {
  const openDialog = document.getElementById("expense-dialog");
  if (openDialog instanceof HTMLDialogElement && openDialog.open) cancelEditing();
}

/** Abre el diálogo con un movimiento cargado para editarlo. */
export function openEditExpense(expense: Expense): void {
  editingId = expense.id;
  setEditMode(true);
  fillForm(expense);
  if (expenseDialog instanceof HTMLDialogElement && !expenseDialog.open)
    expenseDialog.showModal();
}

/** Si se estaba editando ese movimiento, se cancela la edición. */
export function onExpenseDeleted(id: string): void {
  if (editingId === id) cancelEditing();
}

/** Cancela la edición en curso, si la hay (al importar datos o cerrar sesión). */
export function cancelEditingIfAny(): void {
  if (editingId !== null) cancelEditing();
}

/** Abre el formulario completo con los datos del enlace. No guarda nada. */
export function openExpenseFromLink(link: ExpenseLink): void {
  if (!(expenseDialog instanceof HTMLDialogElement)) return;
  cancelEditing(false);
  dom.quickEntry.value = "";
  renderQuickEntryPreview(null);
  dom.amount.value = centsToInputString(link.amountCents);
  dom.note.value = link.note;
  dom.date.value = link.date ?? getTodayIso();
  const category = guessCategoryFromText(link.note, getCategories(getState().data));
  dom.categoryPicker
    .querySelector<HTMLButtonElement>(`[data-category="${category}"]`)
    ?.click();
  if (!expenseDialog.open) expenseDialog.showModal();
  showCompleteExpenseForm();
}

/** Conecta el diálogo, el formulario y la entrada rápida. */
export function mountExpenseDialog(): void {
  if (expenseDialog instanceof HTMLDialogElement) {
    document
      .getElementById("expense-dialog-close")
      ?.addEventListener("click", () => cancelEditing());
    dom.completeExpense.addEventListener("click", () => {
      carryQuickEntryToForm();
      showCompleteExpenseForm();
    });
    expenseDialog.addEventListener("click", (event) => {
      if (event.target === expenseDialog) cancelEditing();
    });
    expenseDialog.addEventListener("cancel", () => {
      const wasEditing = editingId !== null;
      editingId = null;
      setEditMode(false);
      resetForm({ keepContext: !wasEditing });
    });
  }

  dom.form.addEventListener("submit", (event) => {
    event.preventDefault();
    void handleExpenseSubmit();
  });

  dom.cancel.addEventListener("click", () => cancelEditing());

  // Entrada rápida: interpreta textos como «12 café» o «45 supermercado ayer».
  const quickEntryInput = document.getElementById("quick-entry-input");
  const quickEntrySubmit = document.getElementById("quick-entry-submit");
  if (
    quickEntryInput instanceof HTMLInputElement &&
    quickEntrySubmit instanceof HTMLButtonElement
  ) {
    const parseInput = (): ReturnType<typeof parseQuickEntry> => {
      const { data } = getState();
      return parseQuickEntry(
        quickEntryInput.value.trim(),
        getCategories(data),
        data.expenses,
      );
    };
    const addQuickEntry = (): void => {
      const parsed = parseInput();
      if (parsed === null) {
        quickEntryInput.setCustomValidity("Escribe un importe, por ejemplo: 12 café");
        quickEntryInput.reportValidity();
        return;
      }
      quickEntryInput.setCustomValidity("");
      cancelEditing(false);
      dom.amount.value = parsed.amount;
      dom.note.value = parsed.words;
      selectCategory(parsed.category);
      dom.date.value = parsed.date;
      dom.form.requestSubmit();
      quickEntryInput.value = "";
      renderQuickEntryPreview(null);
    };
    quickEntrySubmit.addEventListener("click", addQuickEntry);
    quickEntryInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        addQuickEntry();
      }
    });
    quickEntryInput.addEventListener("input", () => {
      quickEntryInput.setCustomValidity("");
      const parsed = parseInput();
      const amountCents = parsed === null ? null : eurosToCents(parsed.amount);
      renderQuickEntryPreview(
        parsed === null || amountCents === null
          ? null
          : { amountCents, category: parsed.category, date: parsed.date },
      );
    });
  }
}
