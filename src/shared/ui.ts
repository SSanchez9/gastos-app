import { getSavingsSummary } from "./calc";
import { findCategory, getCategories } from "../core/categories";
import { isBuiltInCategoryKey } from "../core/config";
import {
  formatDate,
  formatDayHeading,
  formatMoney,
  formatMonth,
  getTodayIso,
} from "./format";
import type {
  AppState,
  BuiltInCategoryKey,
  CategoryColor,
  CategoryKey,
  IsoDate,
  UserCategory,
} from "../core/types";

export function getElement<T extends HTMLElement>(id: string, type: new () => T): T {
  const element = document.getElementById(id);
  if (!(element instanceof type)) {
    throw new Error(`No se encontró #${id} o no es del tipo esperado`);
  }
  return element;
}

export const dom = {
  monthSelect: getElement("month-select", HTMLInputElement),
  income: getElement("summary-income", HTMLElement),
  spent: getElement("summary-spent", HTMLParagraphElement),
  spentCompare: getElement("summary-spent-compare", HTMLParagraphElement),
  saved: getElement("summary-saved", HTMLParagraphElement),
  savedNote: getElement("summary-saved-note", HTMLParagraphElement),
  savingsPct: getElement("summary-savings-pct", HTMLElement),
  summaryTitle: getElement("summary-title", HTMLHeadingElement),
  categoryTotals: getElement("category-totals", HTMLUListElement),
  categoryEmpty: getElement("category-empty", HTMLParagraphElement),
  breakdownTotal: getElement("breakdown-total", HTMLElement),
  form: getElement("expense-form", HTMLFormElement),
  formTitle: getElement("expense-form-title", HTMLHeadingElement),
  formError: getElement("expense-error", HTMLParagraphElement),
  amount: getElement("expense-amount", HTMLInputElement),
  date: getElement("expense-date", HTMLInputElement),
  category: getElement("expense-category", HTMLSelectElement),
  note: getElement("expense-note", HTMLInputElement),
  submit: getElement("expense-submit", HTMLButtonElement),
  cancel: getElement("expense-cancel", HTMLButtonElement),
  filterCategory: getElement("filter-category", HTMLSelectElement),
  filterChips: getElement("filter-chips", HTMLDivElement),
  categoryPicker: getElement("expense-category-picker", HTMLDivElement),
  wallet: getElement("expense-wallet", HTMLSelectElement),
  currentDate: getElement("current-date", HTMLTimeElement),
  balance: getElement("summary-balance", HTMLParagraphElement),
  balanceNote: getElement("summary-balance-note", HTMLParagraphElement),
  balanceIncome: getElement("balance-income", HTMLElement),
  balanceSpent: getElement("balance-spent", HTMLElement),
  tableWrap: getElement("expense-table-wrap", HTMLDivElement),
  rows: getElement("expense-rows", HTMLDivElement),
  listEmpty: getElement("list-empty", HTMLParagraphElement),
  movementsTotal: getElement("movements-total", HTMLElement),
  movementsTotalLabel: getElement("movements-total-label", HTMLElement),
  remaining: getElement("summary-remaining", HTMLElement),
  remainingCard: getElement("summary-remaining-card", HTMLElement),
  recentActivity: getElement("recent-activity", HTMLUListElement),
  recentEmpty: getElement("recent-empty", HTMLParagraphElement),
  eyeToggle: getElement("hide-amounts", HTMLButtonElement),
  quickEntry: getElement("quick-entry-input", HTMLInputElement),
  quickEntryPanel: getElement("quick-entry-panel", HTMLDivElement),
  quickEntryPreview: getElement("quick-entry-preview", HTMLUListElement),
  completeExpense: getElement("show-complete-expense", HTMLButtonElement),
  toast: getElement("app-toast", HTMLParagraphElement),
};

// ---------- Piezas visuales comunes ----------

export type Tone = "peach" | "mint" | "lilac" | "sky" | "neutral";

/** Fondo del icono de las categorías de siempre (se mantiene el de antes). */
const BUILT_IN_TONE: Record<BuiltInCategoryKey, Tone> = {
  supermercado: "peach",
  personal: "lilac",
  coche: "sky",
  gasolina: "lilac",
  alquiler: "peach",
  casa: "sky",
  otros: "neutral",
  social: "mint",
};

/** Fondo del icono de las categorías creadas, según su color de gráfico. */
const COLOR_TONE: Record<CategoryColor, Tone> = {
  plum: "lilac",
  orange: "peach",
  green: "mint",
  blue: "sky",
  rose: "peach",
  sky: "sky",
  brick: "peach",
  grey: "neutral",
};

/** Lista de categorías de la persona; se actualiza en cada renderApp. */
let categoryList: UserCategory[] = getCategories({ expenses: [] });

/** Lista de categorías de la persona tal como se pintó en el último renderApp. */
export function getCategoryList(): readonly UserCategory[] {
  return categoryList;
}

/** Nombre, icono y color de una categoría (también si ya no está en la lista). */
export function categoryInfo(id: CategoryKey): UserCategory {
  return findCategory(categoryList, id);
}

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

export function createIcon(name: string, className = "icon"): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", className);
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  use.setAttribute("href", `#i-${name}`);
  svg.append(use);
  return svg;
}

export function createBlob(icon: string, tone: Tone): HTMLSpanElement {
  const blob = el("span", `blob blob--${tone}`);
  blob.setAttribute("aria-hidden", "true");
  blob.append(createIcon(icon));
  return blob;
}

export function createCategoryBlob(category: CategoryKey): HTMLSpanElement {
  const info = categoryInfo(category);
  const tone = isBuiltInCategoryKey(category)
    ? BUILT_IN_TONE[category]
    : COLOR_TONE[info.color];
  return createBlob(info.icon, tone);
}

export function createMoney(
  cents: number,
  className: string,
  sign: "" | "+" | "−" = "",
): HTMLElement {
  return el("span", `${className} privacy-amount`, `${sign}${formatMoney(cents)}`);
}

export function capitalize(text: string): string {
  return text.charAt(0).toLocaleUpperCase("es") + text.slice(1);
}

/** "2026-11" → "Noviembre 2026" */
export function monthTitle(month: string): string {
  return capitalize(formatMonth(month).replace(" de ", " "));
}

/** "2026-11" → "noviembre" */
export function monthName(month: string): string {
  return formatMonth(month).split(" de ")[0] ?? formatMonth(month);
}

function isoOffsetFromToday(days: number): IsoDate {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

/** Hoy, Ayer o la fecha corta. */
export function relativeDayLabel(date: IsoDate): string {
  if (date === getTodayIso()) return "Hoy";
  if (date === isoOffsetFromToday(-1)) return "Ayer";
  return formatDate(date);
}

export interface ChartSeries {
  label: string;
  cents: number;
  pct: number;
  color: string;
  savings: boolean;
}

/** Color fijo de una categoría en los gráficos (tokens --cat-* de base.css). */
export function categoryColor(category: CategoryKey): string {
  return `var(--cat-${categoryInfo(category).color})`;
}

/**
 * Series de los gráficos de reparto: todas las categorías de mayor a menor gasto,
 * cada una con su color, y el ahorro al final.
 */
export function buildSeries(
  expenses: readonly { category: CategoryKey; cents: number; pct: number }[],
  savings: { cents: number; pct: number } | null,
): ChartSeries[] {
  const series: ChartSeries[] = [...expenses]
    .sort((a, b) => b.cents - a.cents)
    .map((item) => ({
      label: categoryInfo(item.category).name,
      cents: item.cents,
      pct: item.pct,
      color: categoryColor(item.category),
      savings: false,
    }));
  if (savings !== null && savings.cents > 0) {
    series.push({
      label: "Ahorro",
      cents: savings.cents,
      pct: savings.pct,
      color: "var(--savings-color)",
      savings: true,
    });
  }
  return series;
}

export function setAmountsHidden(hidden: boolean): void {
  document.body.classList.toggle("amounts-hidden", hidden);
  dom.eyeToggle.setAttribute("aria-pressed", String(hidden));
}

let toastTimer: number | undefined;
/** Mensaje breve de confirmación, anunciado por lectores de pantalla. */
export function showToast(message: string): void {
  dom.toast.textContent = message;
  dom.toast.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    dom.toast.hidden = true;
  }, 3200);
}

export function createOption(value: string, label: string): HTMLOptionElement {
  const option = document.createElement("option");
  option.value = value;
  option.textContent = label;
  return option;
}

let categoryControlsKey = "";

/** Primer pintado de los selectores de categoría (antes de cargar los datos). */
export function initCategorySelects(): void {
  renderCategoryControls();
}

/**
 * Rellena los desplegables y selectores de categoría con la lista de la persona.
 * Solo se rehacen si la lista cambia, para no perder el foco ni la selección.
 */
function renderCategoryControls(): void {
  const key = categoryList
    .map((category) => `${category.id}:${category.name}:${category.icon}`)
    .join("|");
  if (key === categoryControlsKey) return;
  categoryControlsKey = key;
  const previousCategory = dom.category.value;
  const previousFilter = dom.filterCategory.value;
  const options = (): HTMLOptionElement[] =>
    categoryList.map((category) => createOption(category.id, category.name));

  dom.category.replaceChildren(...options());
  if (categoryList.some((category) => category.id === previousCategory))
    dom.category.value = previousCategory;
  dom.filterCategory.replaceChildren(createOption("all", "Todas"), ...options());
  dom.filterCategory.value = categoryList.some(
    (category) => category.id === previousFilter,
  )
    ? previousFilter
    : "all";
  const recurringCategory = document.getElementById("recurring-category");
  if (recurringCategory instanceof HTMLSelectElement) {
    const previous = recurringCategory.value;
    recurringCategory.replaceChildren(...options());
    if (categoryList.some((category) => category.id === previous))
      recurringCategory.value = previous;
  }
  // Las etiquetas de filtro actualizan el desplegable y avisan a main.ts con «change».
  dom.filterChips.replaceChildren(
    ...[{ id: "all", name: "Todas" }, ...categoryList].map(({ id, name }) => {
      const button = el("button", "filter", name);
      button.type = "button";
      button.dataset["filter"] = id;
      button.setAttribute("aria-pressed", "false");
      button.addEventListener("click", () => {
        dom.filterCategory.value = id;
        dom.filterCategory.dispatchEvent(new Event("change"));
      });
      return button;
    }),
  );
  dom.categoryPicker.replaceChildren(
    ...categoryList.map((category) => {
      const button = el("button", "category-chip");
      button.type = "button";
      button.dataset["category"] = category.id;
      button.setAttribute("aria-pressed", "false");
      button.append(
        createCategoryBlob(category.id),
        el("span", "category-chip__label", category.name),
      );
      button.addEventListener("click", () => {
        dom.category.value = category.id;
        syncCategoryPicker();
      });
      return button;
    }),
  );
  syncCategoryPicker();
}

export function syncCategoryPicker(): void {
  for (const button of dom.categoryPicker.querySelectorAll<HTMLButtonElement>(
    "[data-category]",
  )) {
    button.setAttribute(
      "aria-pressed",
      String(button.dataset["category"] === dom.category.value),
    );
  }
}

function syncFilterChips(): void {
  for (const button of dom.filterChips.querySelectorAll<HTMLButtonElement>(
    "[data-filter]",
  )) {
    button.setAttribute(
      "aria-pressed",
      String(button.dataset["filter"] === dom.filterCategory.value),
    );
  }
}

// ---------- Movimientos y actividad: agrupados por día ----------

/** Agrupa por fecha (más reciente primero) conservando el orden de entrada. */
export function groupByDay<T extends { date: IsoDate }>(
  items: readonly T[],
): [IsoDate, T[]][] {
  const groups = new Map<IsoDate, T[]>();
  for (const item of items) {
    const group = groups.get(item.date);
    if (group) group.push(item);
    else groups.set(item.date, [item]);
  }
  return [...groups.entries()];
}

export function createDayHeading(date: IsoDate, tag: "h2" | "h3"): HTMLElement {
  return el(tag, "day__title", formatDayHeading(date, getTodayIso()));
}

// ---------- Más: estado de cada sección ----------

function renderMoreStates(state: AppState): void {
  const month = state.ui.selectedMonth;
  const setText = (id: string, text: string): void => {
    const target = document.getElementById(id);
    if (target) target.textContent = text;
  };
  const savings = getSavingsSummary(state.data, month);
  setText(
    "more-income-state",
    savings.incomeCents === null
      ? `Sin ingresos en ${monthName(month)}`
      : `${formatMoney(savings.incomeCents)} en ${monthName(month)}`,
  );
  const active = (state.data.recurring ?? []).filter((item) => item.active);
  setText(
    "more-recurring-state",
    active.length === 0
      ? "Ninguno activo"
      : `${active.length} ${active.length === 1 ? "activo" : "activos"}, ${formatMoney(
          active.reduce((total, item) => total + item.amountCents, 0),
        )} al mes`,
  );
  const wallets = state.data.wallets ?? [];
  setText(
    "more-wallets-state",
    wallets.length === 0
      ? "Ninguna todavía"
      : `${wallets.length} ${wallets.length === 1 ? "cartera" : "carteras"}`,
  );
  const goals = state.data.goals ?? [];
  setText(
    "more-goals-state",
    goals.length === 0
      ? "Aún no tienes metas"
      : `${goals.length} ${goals.length === 1 ? "meta" : "metas"}`,
  );
  const budget = state.data.budgets?.[month] ?? null;
  setText(
    "more-budget-state",
    budget === null
      ? `Sin límite en ${monthName(month)}`
      : `Límite de ${formatMoney(budget)}`,
  );
}

// ---------- Presupuesto, metas, gastos fijos y carteras ----------

export function createStatusPill(
  kind: "ok" | "paused" | "pending" | "soon",
  text: string,
): HTMLElement {
  const pill = el("span", `status-pill status-pill--${kind}`);
  if (kind === "ok") pill.append(createIcon("check", "icon icon--sm"));
  pill.append(el("span", "", text));
  return pill;
}

/** Sincroniza toda la pantalla con el estado. */
export function renderApp(state: AppState): void {
  const today = getTodayIso();
  dom.currentDate.dateTime = today;
  dom.currentDate.textContent = `Hoy es ${formatDate(today)}`;
  categoryList = getCategories(state.data);
  renderCategoryControls();
  dom.monthSelect.value = state.ui.selectedMonth;
  dom.filterCategory.value = state.ui.categoryFilter;
  syncFilterChips();
  renderMoreStates(state);
}
