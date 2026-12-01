import { getCategories } from "../../core/categories";
import { isCategoryKey } from "../../core/config";
import { getState } from "../../core/store";
import type { AppState, CategoryKey, UserCategory } from "../../core/types";
import { clearPlannerError, form, input, showPlannerError } from "../../shared/forms";
import {
  createCategoryBlob,
  createIcon,
  el,
  getCategoryList,
  showToast,
} from "../../shared/ui";
import { addCategory, deleteCategory, renameCategory } from "./categories.actions";

// ---------- Categorías ----------

/** Formulario para cambiar el nombre, oculto dentro de la fila de la categoría. */
function createCategoryEditForm(category: UserCategory): HTMLDivElement {
  const form = el("div", "inline-edit");
  form.hidden = true;
  form.setAttribute("role", "group");
  form.setAttribute("aria-label", `Cambiar el nombre de ${category.name}`);
  const wrap = el("div", "field");
  const input = el("input", "field__input");
  input.id = `category-edit-${category.id}`;
  input.value = category.name;
  input.maxLength = 40;
  input.required = true;
  input.autocomplete = "off";
  input.dataset["categoryName"] = "true";
  const label = el("label", "field__label", "Nombre");
  label.htmlFor = input.id;
  wrap.append(label, input);
  const error = el("p", "form__error");
  error.setAttribute("role", "alert");
  error.dataset["categoryError"] = "true";
  error.hidden = true;
  const buttons = el("div", "button-group");
  for (const [action, text, className] of [
    ["category-save", "Guardar", "button button--small"],
    ["category-cancel", "Cancelar", "button button--ghost button--small"],
  ] as const) {
    const button = el("button", className, text);
    button.type = "button";
    button.dataset["action"] = action;
    button.dataset["id"] = category.id;
    buttons.append(button);
  }
  form.append(wrap, error, buttons);
  return form;
}

/** Pinta la pantalla Categorías. */
export function renderCategories(state: AppState): void {
  const list = document.getElementById("categories-list");
  if (!(list instanceof HTMLUListElement)) return;
  const count = (id: CategoryKey): { expenses: number; recurring: number } => ({
    expenses: state.data.expenses.filter((expense) => expense.category === id).length,
    recurring: (state.data.recurring ?? []).filter((item) => item.category === id).length,
  });
  list.replaceChildren(
    ...getCategoryList().map((category) => {
      const uses = count(category.id);
      const meta =
        uses.expenses === 0 && uses.recurring === 0
          ? "Sin movimientos"
          : [
              uses.expenses > 0
                ? `${uses.expenses} ${uses.expenses === 1 ? "movimiento" : "movimientos"}`
                : "",
              uses.recurring > 0
                ? `${uses.recurring} ${uses.recurring === 1 ? "gasto fijo" : "gastos fijos"}`
                : "",
            ]
              .filter(Boolean)
              .join(" y ");
      const row = el("li", "row row--editable");
      const text = el("span", "row__text");
      text.append(el("span", "row__title", category.name), el("span", "row__meta", meta));
      const actions = el("span", "row__actions");
      const edit = el("button", "icon-btn");
      edit.type = "button";
      edit.dataset["action"] = "category-edit";
      edit.dataset["id"] = category.id;
      edit.setAttribute("aria-label", `Cambiar el nombre de ${category.name}`);
      edit.append(createIcon("edit", "icon icon--sm"));
      actions.append(edit);
      const remove = el("button", "icon-btn icon-btn--danger");
      remove.type = "button";
      remove.dataset["action"] = "category-delete";
      remove.dataset["id"] = category.id;
      remove.setAttribute("aria-label", `Borrar la categoría ${category.name}`);
      remove.disabled = getCategoryList().length === 1;
      remove.append(createIcon("trash", "icon icon--sm"));
      actions.append(remove);
      row.append(
        createCategoryBlob(category.id),
        text,
        actions,
        createCategoryEditForm(category),
      );
      return row;
    }),
  );
  const moreState = document.getElementById("more-categories-state");
  if (moreState)
    moreState.textContent = `${getCategoryList().length} ${getCategoryList().length === 1 ? "categoría" : "categorías"}`;
}

/** Conecta el formulario para añadir categorías y las acciones de cada fila. */
export function mountCategories(): void {
  // ---------- Categorías ----------

  form("category-form")?.addEventListener("submit", (event) => {
    event.preventDefault();
    clearPlannerError("category-error");
    const name = input("category-name");
    if (!name) return;
    void addCategory(name.value).then((result) => {
      if (!result.ok) {
        showPlannerError("category-error", result.error);
        return;
      }
      showToast(`Categoría «${name.value.trim()}» añadida.`);
      form("category-form")?.reset();
      name.focus();
    });
  });

  // Cambiar el nombre: el formulario está oculto dentro de cada fila.
  document.getElementById("categories-list")?.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLButtonElement>("button[data-action]");
    const action = button?.dataset["action"];
    const id = button?.dataset["id"];
    if (!button || !id || !isCategoryKey(id)) return;
    const row = button.closest<HTMLLIElement>(".row--editable");
    const editForm = row?.querySelector<HTMLElement>(".inline-edit");
    if (!row || !editForm) return;
    if (action === "category-edit" || action === "category-cancel") {
      const editing = action === "category-edit";
      row.classList.toggle("is-editing", editing);
      editForm.hidden = !editing;
      if (editing) editForm.querySelector<HTMLInputElement>("input")?.select();
      else row.querySelector<HTMLButtonElement>('[data-action="category-edit"]')?.focus();
      return;
    }
    if (action !== "category-save") return;
    const name = editForm.querySelector<HTMLInputElement>("[data-category-name]");
    const error = editForm.querySelector<HTMLParagraphElement>("[data-category-error]");
    button.disabled = true;
    void renameCategory(id, name?.value ?? "").then((result) => {
      button.disabled = false;
      if (result.ok) showToast("Nombre de la categoría cambiado.");
      else if (error) {
        error.textContent = result.error;
        error.hidden = false;
      }
    });
  });

  // Guardar con Intro dentro del formulario de nombre.
  document.getElementById("categories-list")?.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || !(event.target instanceof HTMLInputElement)) return;
    if (!event.target.matches("[data-category-name]")) return;
    event.preventDefault();
    event.target
      .closest(".inline-edit")
      ?.querySelector<HTMLButtonElement>('[data-action="category-save"]')
      ?.click();
  });

  document.getElementById("categories-list")?.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLButtonElement>(
      "button[data-action='category-delete']",
    );
    const id = button?.dataset["id"];
    if (!button || !id || !isCategoryKey(id)) return;
    const { data } = getState();
    const category = getCategories(data).find((item) => item.id === id);
    if (!category) return;
    const expenses = data.expenses.filter((expense) => expense.category === id).length;
    const recurring = (data.recurring ?? []).filter(
      (item) => item.category === id,
    ).length;
    const moving = [
      expenses > 0 ? `${expenses} ${expenses === 1 ? "movimiento" : "movimientos"}` : "",
      recurring > 0
        ? `${recurring} ${recurring === 1 ? "gasto fijo" : "gastos fijos"}`
        : "",
    ]
      .filter(Boolean)
      .join(" y ");
    // Se avisa antes de mover nada a «Otros».
    const question = moving
      ? `¿Borrar la categoría «${category.name}»? Sus ${moving} pasarán a la categoría «Otros».`
      : `¿Borrar la categoría «${category.name}»?`;
    if (!window.confirm(question)) return;
    button.disabled = true;
    void deleteCategory(id).then((result) => {
      button.disabled = false;
      if (!result.ok) {
        window.alert(result.error);
        return;
      }
      const { movedExpenses, movedRecurring } = result.value;
      const moved = movedExpenses + movedRecurring;
      showToast(
        moved > 0
          ? `Categoría borrada. ${moved} ${moved === 1 ? "elemento pasa" : "elementos pasan"} a «Otros».`
          : "Categoría borrada.",
      );
    });
  });
}
