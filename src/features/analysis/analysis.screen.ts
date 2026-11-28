import type { AppState, CategoryKey } from "../../core/types";
import {
  categoryIncomeShares,
  expensesOfMonth,
  getChartData,
  getSavingsSummary,
  lastSixMonthsSavingsTotals,
  sumCents,
} from "../../shared/calc";
import type { ChartData } from "../../shared/calc";
import { renderMonthColumns } from "../../shared/charts";
import { formatMoney, formatMonth, formatPercent } from "../../shared/format";
import {
  buildSeries,
  categoryColor,
  categoryInfo,
  createIcon,
  createMoney,
  dom,
  el,
  getElement,
} from "../../shared/ui";
import type { ChartSeries } from "../../shared/ui";

const SVG_NS = "http://www.w3.org/2000/svg";
const SIZE = 200;
const CENTER = SIZE / 2;
const RADIUS = 70;
const STROKE = 36;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

const chartDom = {
  container: getElement("chart", HTMLDivElement),
  note: getElement("chart-note", HTMLParagraphElement),
  period: getElement("chart-period", HTMLSpanElement),
  legend: getElement("chart-legend", HTMLUListElement),
  monthly: getElement("monthly-chart", HTMLDivElement),
};

/** Pasa las porciones del mes a series con el color de cada categoría. */
function toSeries(chart: ChartData): ChartSeries[] {
  const expenses: { category: CategoryKey; cents: number; pct: number }[] = [];
  let savings: { cents: number; pct: number } | null = null;
  for (const slice of chart.slices) {
    if (slice.key === "ahorro") savings = { cents: slice.cents, pct: slice.pct };
    else expenses.push({ category: slice.key, cents: slice.cents, pct: slice.pct });
  }
  return buildSeries(expenses, savings);
}

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attributes: Record<string, string> = {},
): SVGElementTagNameMap[K] {
  const element = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attributes)) {
    element.setAttribute(name, value);
  }
  return element;
}

function buildCenterText(savingsPct: number | null): SVGTextElement[] {
  const valueText = svgEl("text", {
    x: String(CENTER),
    y: String(CENTER - 2),
    class: "chart__center-value",
  });
  valueText.textContent = savingsPct === null ? "—" : formatPercent(savingsPct);

  const labelText = svgEl("text", {
    x: String(CENTER),
    y: String(CENTER + 16),
    class: "chart__center-label",
  });
  labelText.textContent = "ahorro";

  return [valueText, labelText];
}

/**
 * Anillo hecho con círculos cuyo trazo se corta con stroke-dasharray.
 * Así un único 100 % se dibuja sin casos especiales.
 */
function buildDonut(
  series: ChartSeries[],
  savingsPct: number | null,
): { svg: SVGSVGElement; tooltip: HTMLSpanElement } {
  const svg = svgEl("svg", {
    viewBox: `0 0 ${SIZE} ${SIZE}`,
    class: "chart__svg",
    role: "group",
    "aria-label":
      "Gastos y ahorro por categoría. Enfoca o señala una sección para ver sus datos.",
  });

  svg.append(
    svgEl("circle", {
      cx: String(CENTER),
      cy: String(CENTER),
      r: String(RADIUS),
      fill: "none",
      "stroke-width": String(STROKE),
      class: "chart__track",
    }),
  );

  // Gira -90º para que la primera porción empiece arriba.
  const group = svgEl("g", { transform: `rotate(-90 ${CENTER} ${CENTER})` });
  const gap = series.length > 1 ? 2 : 0;
  let offset = 0;

  const tooltip = document.createElement("span");
  tooltip.className = "chart__tooltip";
  tooltip.id = "chart-donut-tooltip";
  tooltip.setAttribute("role", "tooltip");
  tooltip.hidden = true;

  const showTooltip = (slice: ChartSeries, x: number, y: number): void => {
    tooltip.textContent = `${slice.label}: ${formatMoney(slice.cents)}, ${formatPercent(slice.pct)}`;
    tooltip.hidden = false;
    const padding = 8;
    const halfWidth = tooltip.offsetWidth / 2;
    const safeX = Math.min(
      chartDom.container.clientWidth - halfWidth - padding,
      Math.max(halfWidth + padding, x),
    );
    const safeY = Math.max(tooltip.offsetHeight + padding, y);
    tooltip.style.left = `${safeX}px`;
    tooltip.style.top = `${safeY}px`;
  };
  const hideTooltip = (): void => {
    tooltip.hidden = true;
  };

  for (const slice of series) {
    const length = (slice.pct / 100) * CIRCUMFERENCE;
    const visible = Math.max(0, length - gap);

    const circle = svgEl("circle", {
      cx: String(CENTER),
      cy: String(CENTER),
      r: String(RADIUS),
      fill: "none",
      stroke: slice.color,
      "stroke-width": String(STROKE),
      "stroke-dasharray": `${visible} ${CIRCUMFERENCE - visible}`,
      "stroke-dashoffset": String(-offset),
      class: "chart__slice",
      tabindex: "0",
      role: "img",
      "aria-label": `${slice.label}: ${formatMoney(slice.cents)}, ${formatPercent(slice.pct)}`,
      "aria-describedby": tooltip.id,
    });

    const title = svgEl("title");
    title.textContent = `${slice.label}: ${formatMoney(slice.cents)} (${formatPercent(slice.pct)})`;
    circle.append(title);
    circle.addEventListener("pointerenter", (event) => {
      if (event.pointerType !== "mouse") return;
      const rect = chartDom.container.getBoundingClientRect();
      showTooltip(slice, event.clientX - rect.left, event.clientY - rect.top);
    });
    circle.addEventListener("pointermove", (event) => {
      if (event.pointerType !== "mouse") return;
      const rect = chartDom.container.getBoundingClientRect();
      showTooltip(slice, event.clientX - rect.left, event.clientY - rect.top);
    });
    circle.addEventListener("pointerleave", (event) => {
      if (event.pointerType === "mouse") hideTooltip();
    });
    circle.addEventListener("focus", () => {
      const circleRect = circle.getBoundingClientRect();
      const containerRect = chartDom.container.getBoundingClientRect();
      showTooltip(
        slice,
        circleRect.left + circleRect.width / 2 - containerRect.left,
        circleRect.top + circleRect.height / 2 - containerRect.top,
      );
    });
    circle.addEventListener("blur", hideTooltip);
    group.append(circle);

    offset += length;
  }

  svg.append(group, ...buildCenterText(savingsPct));
  return { svg, tooltip };
}

function createLegendItem(slice: ChartSeries): HTMLLIElement {
  const dot = document.createElement("span");
  dot.className = "series__dot";
  dot.style.setProperty("--c", slice.color);
  dot.setAttribute("aria-hidden", "true");

  const name = document.createElement("span");
  name.className = "series__name";
  name.textContent = slice.label;

  const amount = document.createElement("strong");
  amount.className = "series__amount privacy-amount";
  amount.textContent = formatMoney(slice.cents);

  const percentage = document.createElement("span");
  percentage.className = "series__pct";
  percentage.textContent = formatPercent(slice.pct);

  const item = document.createElement("li");
  item.className = "series__item";
  item.append(dot, name, amount, percentage);
  return item;
}

function renderMonthlyChart(state: AppState): void {
  renderMonthColumns(
    chartDom.monthly,
    lastSixMonthsSavingsTotals(state.data, state.ui.selectedMonth),
    "month-tooltip",
  );
}

function createBreakdownItem(
  category: CategoryKey,
  cents: number,
  pct: number | null,
  maxCents: number,
): HTMLLIElement {
  const name = el("span", "hbar__name");
  name.append(
    createIcon(categoryInfo(category).icon, "icon icon--sm"),
    el("span", "", categoryInfo(category).name),
  );
  const value = el("span", "hbar__value");
  value.append(
    createMoney(cents, "hbar__amount"),
    el("span", "hbar__pct", pct === null ? "—" : formatPercent(pct)),
  );
  const track = el("span", "hbar__track");
  track.setAttribute("aria-hidden", "true");
  const fill = el("span", "hbar__fill");
  fill.style.setProperty("--v", `${maxCents > 0 ? (cents / maxCents) * 100 : 0}%`);
  fill.style.setProperty("--c", categoryColor(category));
  track.append(fill);
  const item = el("li", "hbar");
  item.append(name, value, track);
  return item;
}

/** Desglose por categoría: lo gastado en cada una y su parte del sueldo. */
function renderBreakdown(state: AppState): void {
  const month = state.ui.selectedMonth;
  const expenses = state.data.expenses;
  dom.breakdownTotal.textContent = formatMoney(
    sumCents(expensesOfMonth(expenses, month)),
  );
  const savings = getSavingsSummary(state.data, month);
  const totals = categoryIncomeShares(expenses, month, savings.incomeCents);
  const maxCents = Math.max(0, ...totals.map((item) => item.cents));
  dom.categoryTotals.replaceChildren(
    ...totals.map((item) =>
      createBreakdownItem(item.category, item.cents, item.incomePct, maxCents),
    ),
  );
  dom.categoryTotals.hidden = totals.length === 0;
  dom.categoryEmpty.hidden = totals.length > 0;
}

/** Dibuja el reparto de gastos y la evolución mensual con los datos cargados. */
function renderChart(state: AppState): void {
  const month = state.ui.selectedMonth;
  const chart = getChartData(state.data, month);
  const savings = getSavingsSummary(state.data, month);
  chartDom.period.textContent = formatMonth(month);
  renderMonthlyChart(state);

  if (chart.kind === "empty") {
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent =
      "Aún no hay datos este mes. Añade gastos y registra el sueldo para ver el gráfico.";
    chartDom.container.replaceChildren(empty);
    chartDom.legend.replaceChildren();
    chartDom.note.textContent = "";
    return;
  }

  const series = toSeries(chart);
  const donut = buildDonut(series, savings.savingsPct);
  chartDom.container.replaceChildren(donut.svg, donut.tooltip);
  chartDom.legend.replaceChildren(...series.map(createLegendItem));
  chartDom.note.textContent =
    chart.kind === "income"
      ? `Reparto del sueldo de ${formatMonth(month)}.`
      : chart.kind === "deficit"
        ? "Los gastos superan los ingresos del mes."
        : "Registra el sueldo para calcular el porcentaje de ahorro.";
}

/** Pinta la pantalla Análisis del mes elegido. */
export function renderAnalysis(state: AppState): void {
  renderChart(state);
  renderBreakdown(state);
}
