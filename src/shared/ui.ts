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

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const countAnimations = new WeakMap<HTMLElement, number>();

function paintHeroAmount(target: HTMLElement, text: string): void {
  const decimalIndex = text.lastIndexOf(",");
  if (decimalIndex < 0) {
    target.textContent = text;
    return;
  }
  target.replaceChildren(
    el("span", "", text.slice(0, decimalIndex)),
    el("span", "hero__decimals", text.slice(decimalIndex)),
  );
}

/**
 * Cifra grande de una tarjeta violeta, con los decimales más pequeños. Cuando cambia
 * (al abrir la app o al cambiar de mes) cuenta desde la cifra anterior hasta la nueva:
 * el tarro «se llena». Sin animaciones del sistema o fuera de pantalla, sale directa.
 */
export function renderHeroAmount(target: HTMLElement, cents: number | null): void {
  window.cancelAnimationFrame(countAnimations.get(target) ?? 0);
  const previous = target.dataset["cents"];
  if (cents === null) {
    delete target.dataset["cents"];
    paintHeroAmount(target, "—");
    return;
  }
  target.dataset["cents"] = String(cents);
  const from = previous === undefined ? 0 : Number(previous);
  if (from === cents || reducedMotion.matches || target.offsetParent === null) {
    paintHeroAmount(target, formatMoney(cents));
    return;
  }
  const duration =
    parseFloat(
      getComputedStyle(document.documentElement).getPropertyValue("--dur-count"),
    ) || 650;
  const start = performance.now();
  const step = (now: number): void => {
    const progress = Math.min(1, (now - start) / duration);
    // Frena al final, como el líquido que se asienta.
    const eased = 1 - (1 - progress) ** 4;
    paintHeroAmount(target, formatMoney(Math.round(from + (cents - from) * eased)));
    if (progress < 1) countAnimations.set(target, window.requestAnimationFrame(step));
  };
  countAnimations.set(target, window.requestAnimationFrame(step));
}

export function setAmountsHidden(hidden: boolean): void {
  document.body.classList.toggle("amounts-hidden", hidden);
  dom.eyeToggle.setAttribute("aria-pressed", String(hidden));
}

/** Botón opcional de un aviso, como «Deshacer». */
export interface ToastAction {
  label: string;
  onClick: () => void;
}

const TOAST_MS = 3200;
// Con un botón hay que dar tiempo a leer y pulsar.
const TOAST_ACTION_MS = 8000;
let toastTimer: number | undefined;
let toastDuration = TOAST_MS;
let toastPausable = false;

function hideToast(): void {
  window.clearTimeout(toastTimer);
  dom.toast.hidden = true;
  dom.toast.replaceChildren();
}

function scheduleToastHide(): void {
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(hideToast, toastDuration);
}

// Mientras el ratón o el foco están en un aviso con botón, no desaparece.
for (const type of ["pointerenter", "focusin"] as const) {
  dom.toast.addEventListener(type, () => {
    if (toastPausable) window.clearTimeout(toastTimer);
  });
}
for (const type of ["pointerleave", "focusout"] as const) {
  dom.toast.addEventListener(type, () => {
    if (toastPausable && !dom.toast.hidden) scheduleToastHide();
  });
}

/** Mensaje breve de confirmación, anunciado por lectores de pantalla. */
export function showToast(message: string, action?: ToastAction): void {
  dom.toast.replaceChildren(el("span", "toast__text", message));
  toastPausable = action !== undefined;
  toastDuration = action === undefined ? TOAST_MS : TOAST_ACTION_MS;
  if (action !== undefined) {
    const button = el("button", "toast__action", action.label);
    button.type = "button";
    button.addEventListener("click", () => {
      hideToast();
      action.onClick();
    });
    dom.toast.append(button);
  }
  dom.toast.hidden = false;
  scheduleToastHide();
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

// ---------- Etiqueta de estado (metas y gastos fijos) ----------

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
}
