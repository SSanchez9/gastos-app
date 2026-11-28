import { getState } from "../../core/state";
import type { AppState, IsoDate } from "../../core/types";
import { getSavingsSummary } from "../../shared/calc";
import {
  centsToInputString,
  eurosToCents,
  formatDate,
  formatMoney,
  formatMonth,
  getTodayIso,
} from "../../shared/format";
import {
  createBlob,
  createIcon,
  createMoney,
  dom,
  el,
  monthTitle,
} from "../../shared/ui";
import {
  addIncomeEntry,
  clearIncome,
  deleteIncomeEntry,
  setIncome,
  updateIncomeEntry,
} from "./income.actions";

/** Pinta la pantalla Ingresos del mes elegido. */
export function renderIncome(state: AppState): void {
  const month = state.ui.selectedMonth;
  const savings = getSavingsSummary(state.data, month);
  const incomeMonthLabel = document.getElementById("income-month-label");
  const incomeTotalMonth = document.getElementById("income-total-month");
  if (incomeMonthLabel) incomeMonthLabel.textContent = monthTitle(month);
  if (incomeTotalMonth)
    incomeTotalMonth.textContent = formatMonth(month).replace(" de ", " ");

  dom.income.textContent =
    savings.incomeCents === null ? "—" : formatMoney(savings.incomeCents);
  renderIncomeEntries(state);
}

function renderIncomeEntries(state: AppState): void {
  const list = document.getElementById("income-entry-list");
  const empty = document.getElementById("income-entry-empty");
  const countLabel = document.getElementById("income-entry-count");
  const month = state.ui.selectedMonth;
  const entries = (state.data.incomeEntries ?? [])
    .filter((entry) => entry.date.slice(0, 7) === month)
    .map((entry) => ({
      id: entry.id,
      title: entry.legacySourceMonth ? "Ingreso mensual" : entry.title,
      amountCents: entry.amountCents,
      dateLabel: entry.legacySourceMonth
        ? formatMonth(entry.legacySourceMonth)
        : formatDate(entry.date),
      sortDate: entry.date,
      createdAt: entry.createdAt,
      legacy: false,
    }));
  const migratedMonths = new Set(state.data.migratedIncomeMonths ?? []);
  for (const [legacyMonth, amountCents] of Object.entries(state.data.income.byMonth)) {
    if (legacyMonth !== month || migratedMonths.has(legacyMonth)) continue;
    entries.push({
      id: `legacy-income:${legacyMonth}`,
      title: "Ingreso mensual",
      amountCents,
      dateLabel: formatMonth(legacyMonth),
      sortDate: `${legacyMonth}-01`,
      createdAt: 0,
      legacy: true,
    });
  }
  entries.sort(
    (a, b) => b.sortDate.localeCompare(a.sortDate) || b.createdAt - a.createdAt,
  );
  const count = entries.length;
  if (countLabel)
    countLabel.textContent = `${count} ${count === 1 ? "ingreso" : "ingresos"}`;
  if (list instanceof HTMLUListElement) {
    list.replaceChildren(
      ...entries.map((entry) => {
        const item = el("li", "row row--editable");
        const detail = el("span", "row__text");
        detail.append(
          el("span", "row__title", entry.title),
          el("span", "row__meta", entry.dateLabel),
        );
        const actions = el("span", "row__actions");
        for (const [action, label, icon] of [
          ["income-edit", "Editar", "edit"],
          ["income-delete", "Eliminar", "trash"],
        ] as const) {
          const button = el(
            "button",
            action === "income-delete" ? "icon-btn icon-btn--danger" : "icon-btn",
          );
          button.type = "button";
          button.dataset["action"] = action;
          button.dataset["id"] = entry.id;
          button.setAttribute("aria-label", `${label} ${entry.title}`);
          button.append(createIcon(icon, "icon icon--sm"));
          actions.append(button);
        }
        item.append(
          createBlob("arrow-in", "mint"),
          detail,
          createMoney(entry.amountCents, "row__amount row__amount--in", "+"),
          actions,
          createIncomeEditForm(entry),
        );
        return item;
      }),
    );
  }
  if (empty instanceof HTMLParagraphElement) empty.hidden = count > 0;
}

/**
 * Formulario de edición de un ingreso, oculto dentro de su fila. El ingreso mensual
 * heredado (income.byMonth) solo admite cambiar el importe.
 */
function createIncomeEditForm(entry: {
  id: string;
  title: string;
  amountCents: number;
  sortDate: IsoDate;
  legacy: boolean;
}): HTMLDivElement {
  const form = el("div", "inline-edit");
  form.hidden = true;
  form.setAttribute("role", "group");
  form.setAttribute("aria-label", `Editar ${entry.title}`);
  const field = (
    name: "title" | "amount" | "date",
    labelText: string,
    value: string,
  ): void => {
    const wrap = el("div", "field");
    const input = el("input", "field__input");
    input.id = `income-edit-${name}-${entry.id}`;
    input.value = value;
    input.required = true;
    input.autocomplete = "off";
    input.dataset["incomeField"] = name;
    if (name === "title") input.maxLength = 80;
    if (name === "amount") input.inputMode = "decimal";
    if (name === "date") input.type = "date";
    const label = el("label", "field__label", labelText);
    label.htmlFor = input.id;
    wrap.append(label, input);
    form.append(wrap);
  };
  if (!entry.legacy) field("title", "Título", entry.title);
  field("amount", "Importe (€)", centsToInputString(entry.amountCents));
  if (!entry.legacy) field("date", "Fecha", entry.sortDate);
  const error = el("p", "form__error");
  error.setAttribute("role", "alert");
  error.dataset["incomeError"] = "true";
  error.hidden = true;
  const actions = el("div", "button-group");
  const save = el("button", "button button--small", "Guardar cambios");
  save.type = "button";
  save.dataset["action"] = "income-save";
  save.dataset["id"] = entry.id;
  const cancel = el("button", "button button--ghost button--small", "Cancelar");
  cancel.type = "button";
  cancel.dataset["action"] = "income-cancel";
  cancel.dataset["id"] = entry.id;
  actions.append(save, cancel);
  form.append(error, actions);
  return form;
}

/** Conecta el formulario para añadir ingresos y las acciones de cada fila. */
export function mountIncome(): void {
  const incomeEntryForm = document.getElementById("income-entry-form");
  const incomeEntryDate = document.getElementById("income-entry-date");
  const incomeEntryAmount = document.getElementById("income-entry-amount");
  const incomeEntryTitle = document.getElementById("income-entry-title");
  const incomeEntryError = document.getElementById("income-entry-error");
  if (incomeEntryDate instanceof HTMLInputElement) incomeEntryDate.value = getTodayIso();
  if (incomeEntryForm instanceof HTMLFormElement) {
    incomeEntryForm.addEventListener("submit", (event) => {
      event.preventDefault();
      if (
        !(incomeEntryTitle instanceof HTMLInputElement) ||
        !(incomeEntryAmount instanceof HTMLInputElement) ||
        !(incomeEntryDate instanceof HTMLInputElement)
      )
        return;
      const amountCents = eurosToCents(incomeEntryAmount.value);
      if (amountCents === null) {
        if (incomeEntryError instanceof HTMLParagraphElement) {
          incomeEntryError.textContent = "Introduce un importe válido.";
          incomeEntryError.hidden = false;
        }
        return;
      }
      void addIncomeEntry({
        title: incomeEntryTitle.value,
        amountCents,
        date: incomeEntryDate.value,
      }).then((result) => {
        if (!result.ok) {
          if (incomeEntryError instanceof HTMLParagraphElement) {
            incomeEntryError.textContent = result.error;
            incomeEntryError.hidden = false;
          }
          return;
        }
        incomeEntryForm.reset();
        incomeEntryDate.value = getTodayIso();
        if (incomeEntryError instanceof HTMLParagraphElement)
          incomeEntryError.hidden = true;
      });
    });
  }

  document.getElementById("income-entry-list")?.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLButtonElement>("button[data-action]");
    const id = button?.dataset["id"];
    if (!button || !id) return;
    const action = button.dataset["action"];
    const current = getState();
    const legacyId = `legacy-income:${current.ui.selectedMonth}`;
    const entry = (current.data.incomeEntries ?? []).find((item) => item.id === id);

    // Edición dentro de la fila: el formulario está oculto en el mismo elemento.
    const row = button.closest<HTMLLIElement>(".row--editable");
    const editForm = row?.querySelector<HTMLElement>(".inline-edit");
    if (action === "income-edit" || action === "income-cancel") {
      if (!row || !editForm) return;
      const editing = action === "income-edit";
      row.classList.toggle("is-editing", editing);
      editForm.hidden = !editing;
      if (editing) editForm.querySelector<HTMLInputElement>("input")?.focus();
      else row.querySelector<HTMLButtonElement>('[data-action="income-edit"]')?.focus();
      return;
    }
    // Guardar o eliminar exige que el ingreso exista en el estado actual.
    if (!entry && id !== legacyId) return;
    if (action === "income-save") {
      if (!editForm) return;
      const field = (name: string): HTMLInputElement | null =>
        editForm.querySelector<HTMLInputElement>(`[data-income-field="${name}"]`);
      const error = editForm.querySelector<HTMLParagraphElement>("[data-income-error]");
      const showError = (message: string): void => {
        if (!error) return;
        error.textContent = message;
        error.hidden = false;
      };
      const amountCents = eurosToCents(field("amount")?.value ?? "");
      if (amountCents === null) {
        showError("Introduce un importe válido, por ejemplo 1.250,00.");
        return;
      }
      button.disabled = true;
      const saving = entry
        ? updateIncomeEntry(id, {
            title: field("title")?.value ?? entry.title,
            amountCents,
            date: field("date")?.value ?? entry.date,
          })
        : setIncome(current.ui.selectedMonth, amountCents);
      void saving.then((result) => {
        button.disabled = false;
        // Si se guarda, la suscripción vuelve a pintar la lista con el formulario cerrado.
        if (!result.ok) showError(result.error);
      });
      return;
    }

    if (action !== "income-delete") return;
    if (!entry) {
      if (window.confirm("¿Eliminar el ingreso mensual guardado este mes?")) {
        void clearIncome(current.ui.selectedMonth).then((result) => {
          if (!result.ok) window.alert(result.error);
        });
      }
      return;
    }
    if (window.confirm(`¿Eliminar el ingreso «${entry.title}»?`)) {
      const deletion = entry.legacySourceMonth
        ? clearIncome(entry.legacySourceMonth)
        : deleteIncomeEntry(id);
      void deletion.then((result) => {
        if (!result.ok) window.alert(result.error);
      });
    }
  });
}
