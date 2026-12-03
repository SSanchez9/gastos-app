import type { AppState, CategoryKey, IsoDate } from "../../core/types";
import {
  categoryIncomeShares,
  compareWithPreviousMonth,
  dailyBudgetAllowance,
  expensesOfMonth,
  getSavingsSummary,
  sumCents,
} from "../../shared/calc";
import type { MonthComparison } from "../../shared/calc";
import {
  formatDate,
  formatMoney,
  formatPercent,
  getTodayIso,
  shiftMonth,
} from "../../shared/format";
import {
  buildSeries,
  categoryInfo,
  createBlob,
  createCategoryBlob,
  createDayHeading,
  createMoney,
  dom,
  el,
  groupByDay,
  monthName,
} from "../../shared/ui";
import type { ChartSeries } from "../../shared/ui";
import { dueDateOf, isRegisteredIn } from "../recurring/recurring";

/** Tarjeta principal: lo ahorrado en el mes, con ingresos y gastado. */
function renderHero(state: AppState): void {
  const month = state.ui.selectedMonth;
  const savings = getSavingsSummary(state.data, month);
  dom.saved.textContent =
    savings.savedCents === null ? "—" : formatMoney(savings.savedCents);

  // Cifra principal: los decimales van más pequeños.
  const balanceText = savings.savedCents === null ? "—" : formatMoney(savings.savedCents);
  dom.balance.replaceChildren();
  const decimalIndex = balanceText.lastIndexOf(",");
  if (decimalIndex < 0) dom.balance.textContent = balanceText;
  else {
    const integer = el("span", "", balanceText.slice(0, decimalIndex));
    const decimals = el("span", "hero__decimals", balanceText.slice(decimalIndex));
    dom.balance.append(integer, decimals);
  }
  dom.summaryTitle.textContent =
    savings.savedCents === null
      ? `Ahorro de ${monthName(month)}`
      : savings.isDeficit
        ? `En ${monthName(month)} has gastado de más`
        : `En ${monthName(month)} has ahorrado`;
  dom.remaining.textContent =
    savings.savedCents === null ? "—" : formatMoney(savings.savedCents);
  dom.remainingCard.textContent =
    savings.savedCents === null ? "—" : formatMoney(savings.savedCents);
  dom.balanceIncome.textContent =
    savings.incomeCents === null ? "—" : formatMoney(savings.incomeCents);
  const monthSpent = sumCents(expensesOfMonth(state.data.expenses, month));
  dom.balanceSpent.textContent = formatMoney(monthSpent);
  dom.balanceNote.textContent =
    savings.savedCents === null
      ? "Registra tus ingresos para ver tu balance."
      : savings.isDeficit
        ? "Este mes has gastado más de lo que ingresaste."
        : "";
  dom.balanceNote.hidden = dom.balanceNote.textContent === "";
  dom.balanceNote.className = savings.isDeficit
    ? "hero__status hero__status--negative"
    : "hero__status";
  dom.savingsPct.textContent =
    savings.savingsPct === null ? "—" : formatPercent(savings.savingsPct);

  let noteText = "";
  let noteKind: "none" | "deficit" = "none";
  if (savings.incomeCents === null) {
    noteText = "Registra ingresos del mes para calcular el ahorro.";
  } else if (savings.isDeficit) {
    noteText = "Has gastado más de lo que ingresaste este mes.";
    noteKind = "deficit";
  }
  dom.savedNote.textContent = noteText;
  dom.savedNote.className = `card__note card__note--${noteKind}`;
}

type Trend = "up" | "down" | "flat" | "none";

function describeComparison(comparison: MonthComparison): { text: string; trend: Trend } {
  // Tono que anima primero: lo bueno se celebra y lo demás se cuenta sin reñir.
  const previousName = monthName(comparison.previousMonth);
  const { currentCents, previousCents, diffCents, diffPct } = comparison;

  if (currentCents === 0 && previousCents === 0) {
    return { text: "Aún no hay gastos este mes ni el anterior.", trend: "none" };
  }
  if (previousCents === 0 || diffPct === null) {
    return {
      text: `No hay gastos de ${previousName} con los que comparar.`,
      trend: "none",
    };
  }
  if (diffCents === 0) {
    return { text: `Vas igual que en ${previousName}.`, trend: "flat" };
  }
  if (diffCents > 0) {
    return {
      text: `${formatMoney(diffCents)} más que en ${previousName} (+${formatPercent(diffPct)})`,
      trend: "up",
    };
  }
  return {
    text: `¡Bien! ${formatMoney(-diffCents)} menos que en ${previousName} (−${formatPercent(-diffPct)})`,
    trend: "down",
  };
}

/** Lo gastado en el mes comparado con el anterior. */
function renderSpent(state: AppState): void {
  const month = state.ui.selectedMonth;
  const expenses = state.data.expenses;

  const spentCents = sumCents(expensesOfMonth(expenses, month));
  dom.spent.textContent = formatMoney(spentCents);

  const comparison = describeComparison(compareWithPreviousMonth(expenses, month));
  dom.spentCompare.textContent = comparison.text;
  dom.spentCompare.className = `hero-chip hero-chip--${comparison.trend}`;
}

interface DayItem {
  id: string;
  date: IsoDate;
  createdAt: number;
  title: string;
  subtitle: string;
  amountCents: number;
  income: boolean;
  category: CategoryKey | null;
}

function renderRecentActivity(state: AppState): void {
  const month = state.ui.selectedMonth;
  const items: DayItem[] = state.data.expenses
    .filter((expense) => expense.date.slice(0, 7) === month)
    .map((expense) => ({
      id: expense.id,
      date: expense.date,
      createdAt: expense.createdAt,
      title: expense.note || categoryInfo(expense.category).name,
      subtitle: expense.note ? categoryInfo(expense.category).name : "Sin nota",
      amountCents: expense.amountCents,
      income: false,
      category: expense.category,
    }));
  for (const entry of state.data.incomeEntries ?? []) {
    if (entry.date.slice(0, 7) !== month) continue;
    items.push({
      id: entry.id,
      date: entry.date,
      createdAt: entry.createdAt,
      title: entry.title,
      subtitle: "Ingreso",
      amountCents: entry.amountCents,
      income: true,
      category: null,
    });
  }
  for (const [incomeMonth, amountCents] of Object.entries(state.data.income.byMonth)) {
    if (incomeMonth !== month || (state.data.migratedIncomeMonths ?? []).includes(month))
      continue;
    items.push({
      id: `legacy-${incomeMonth}`,
      date: `${incomeMonth}-01`,
      createdAt: 0,
      title: "Ingreso mensual",
      subtitle: "Ingreso",
      amountCents,
      income: true,
      category: null,
    });
  }
  const recent = items
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)
    .slice(0, 5);
  dom.recentActivity.replaceChildren(
    ...groupByDay(recent).map(([date, dayItems]) => {
      const day = el("li", "day");
      const list = el("ul", "rows");
      list.append(
        ...dayItems.map((entry) => {
          const row = el("li", "row");
          const text = el("span", "row__text");
          text.append(
            el("span", "row__title", entry.title),
            el("span", "row__meta", entry.subtitle),
          );
          row.append(
            entry.category === null
              ? createBlob("arrow-in", "mint")
              : createCategoryBlob(entry.category),
            text,
            createMoney(
              entry.amountCents,
              entry.income ? "row__amount row__amount--in" : "row__amount",
              entry.income ? "+" : "−",
            ),
          );
          return row;
        }),
      );
      day.append(createDayHeading(date, "h3"), list);
      return day;
    }),
  );
  dom.recentEmpty.hidden = recent.length > 0;
}

/** Presupuesto, próximo gasto fijo, meta y reparto del ingreso. */

function renderHomeHighlights(state: AppState): void {
  const month = state.ui.selectedMonth;
  const spentCents = sumCents(expensesOfMonth(state.data.expenses, month));
  const budget = state.data.budgets?.[month] ?? null;
  const budgetValue = document.getElementById("home-budget-value");
  const budgetNote = document.getElementById("home-budget-note");
  const budgetMeter = document.getElementById("home-budget-meter");
  const budgetFill = document.getElementById("home-budget-fill");
  const budgetRingLabel = document.getElementById("home-budget-ring-label");
  if (
    budgetValue instanceof HTMLElement &&
    budgetNote instanceof HTMLElement &&
    budgetMeter instanceof HTMLElement &&
    budgetFill instanceof HTMLElement &&
    budgetRingLabel instanceof HTMLElement
  ) {
    if (budget === null) {
      budgetValue.textContent = "Sin límite definido";
      budgetNote.textContent = "Aún no has fijado un presupuesto.";
      budgetMeter.hidden = true;
      budgetFill.style.width = "0%";
      budgetMeter.style.setProperty("--v", "0");
      budgetRingLabel.textContent = "";
      budgetMeter.removeAttribute("aria-valuenow");
      budgetMeter.removeAttribute("aria-valuetext");
    } else {
      const usedPct =
        budget > 0
          ? Math.min(100, (spentCents / budget) * 100)
          : spentCents > 0
            ? 100
            : 0;
      const remaining = Math.max(0, budget - spentCents);
      const daily = dailyBudgetAllowance(remaining, month, getTodayIso());
      budgetValue.textContent = `Quedan ${formatMoney(remaining)}`;
      budgetNote.textContent =
        daily === null
          ? `Has usado el ${formatPercent(usedPct)} de ${formatMoney(budget)}`
          : `Unos ${formatMoney(daily)} al día hasta fin de mes`;
      budgetMeter.hidden = false;
      budgetFill.style.width = `${usedPct}%`;
      budgetMeter.style.setProperty("--v", String(usedPct));
      budgetRingLabel.textContent = formatPercent(Math.round(usedPct));
      budgetMeter.setAttribute("aria-valuenow", String(Math.round(usedPct)));
      budgetMeter.setAttribute(
        "aria-valuetext",
        `${formatPercent(usedPct)} del presupuesto utilizado`,
      );
      budgetMeter.classList.toggle(
        "ring--warning",
        spentCents >= budget * 0.75 && spentCents < budget,
      );
      budgetMeter.classList.toggle("ring--danger", spentCents >= budget);
    }
  }

  const recurring = (state.data.recurring ?? []).filter((item) => item.active);
  const today = getTodayIso();
  const todayMonth = today.slice(0, 7);
  const todayDay = Number(today.slice(8, 10));
  const unregistered = recurring.filter(
    (template) => !isRegisteredIn(state, template, month),
  );
  const upcoming = unregistered
    .filter(
      (template) =>
        month > todayMonth || (month === todayMonth && template.dayOfMonth > todayDay),
    )
    .sort((a, b) => a.dayOfMonth - b.dayOfMonth)[0];
  const pending =
    month === todayMonth
      ? unregistered
          .filter((template) => template.dayOfMonth <= todayDay)
          .sort((a, b) => a.dayOfMonth - b.dayOfMonth)[0]
      : undefined;
  // Si este mes ya está todo registrado, se anuncia el primero del mes siguiente.
  const nextMonth = shiftMonth(month, 1);
  const nextMonthFirst =
    upcoming === undefined && pending === undefined && month >= todayMonth
      ? [...recurring].sort((a, b) => a.dayOfMonth - b.dayOfMonth)[0]
      : undefined;
  const nextRecurring = upcoming ?? pending ?? nextMonthFirst;
  const recurringName = document.getElementById("home-recurring-name");
  const recurringDate = document.getElementById("home-recurring-date");
  const recurringAmount = document.getElementById("home-recurring-amount");
  const recurringCal = document.getElementById("home-recurring-cal");
  const recurringCalMonth = document.getElementById("home-recurring-cal-month");
  const recurringCalDay = document.getElementById("home-recurring-cal-day");
  if (
    recurringName instanceof HTMLElement &&
    recurringDate instanceof HTMLElement &&
    recurringAmount instanceof HTMLElement &&
    recurringCal instanceof HTMLElement &&
    recurringCalMonth instanceof HTMLElement &&
    recurringCalDay instanceof HTMLElement
  ) {
    if (nextRecurring) {
      const dueDate = dueDateOf(
        nextRecurring === nextMonthFirst ? nextMonth : month,
        nextRecurring.dayOfMonth,
      );
      const [day = "", shortMonth = ""] = formatDate(dueDate).split(" ");
      recurringName.textContent = nextRecurring.name;
      recurringDate.textContent =
        nextRecurring === pending
          ? `Pendiente desde el ${formatDate(dueDate)}`
          : `Se cargará el ${formatDate(dueDate)}`;
      recurringAmount.textContent = formatMoney(nextRecurring.amountCents);
      recurringAmount.hidden = false;
      recurringCalMonth.textContent = shortMonth;
      recurringCalDay.textContent = day;
      recurringCal.hidden = false;
    } else {
      recurringName.textContent =
        recurring.length === 0 ? "Sin gastos fijos activos" : "Sin pagos pendientes";
      recurringDate.textContent = "";
      recurringAmount.textContent = "";
      recurringAmount.hidden = true;
      recurringCal.hidden = true;
    }
  }

  const goals = state.data.goals ?? [];
  const goal = goals.find((item) => item.savedCents < item.targetCents) ?? goals[0];
  const goalName = document.getElementById("home-goal-name");
  const goalNote = document.getElementById("home-goal-note");
  const goalMeter = document.getElementById("home-goal-meter");
  const goalFill = document.getElementById("home-goal-fill");
  const goalPct = document.getElementById("home-goal-pct");
  if (
    goalName instanceof HTMLElement &&
    goalNote instanceof HTMLElement &&
    goalMeter instanceof HTMLElement &&
    goalFill instanceof HTMLElement &&
    goalPct instanceof HTMLElement
  ) {
    if (goal) {
      const progress = Math.min(100, (goal.savedCents / goal.targetCents) * 100);
      goalName.textContent = goal.name;
      goalNote.textContent = `${formatMoney(goal.savedCents)} de ${formatMoney(goal.targetCents)}`;
      goalMeter.hidden = false;
      goalMeter.setAttribute("aria-label", `Progreso de la meta ${goal.name}`);
      goalMeter.style.setProperty("--v", `${progress}%`);
      goalPct.textContent = formatPercent(Math.round(progress));
      goalMeter.setAttribute("aria-valuenow", String(Math.round(progress)));
      goalMeter.setAttribute("aria-valuetext", `${formatPercent(progress)} completado`);
    } else {
      goalName.textContent = "Aún no tienes metas";
      goalNote.textContent = "Crea una meta para seguir tu ahorro.";
      goalMeter.hidden = true;
      goalMeter.style.setProperty("--v", "0%");
      goalPct.textContent = "";
      goalMeter.removeAttribute("aria-valuenow");
      goalMeter.removeAttribute("aria-valuetext");
    }
    goalFill.removeAttribute("style");
  }

  const savings = getSavingsSummary(state.data, month);
  const distributionBar = document.getElementById("income-distribution-bar");
  const distributionLegend = document.getElementById("income-distribution-legend");
  const distributionNote = document.getElementById("income-distribution-note");
  if (
    distributionBar instanceof HTMLElement &&
    distributionLegend instanceof HTMLUListElement &&
    distributionNote instanceof HTMLElement
  ) {
    const shares = categoryIncomeShares(state.data.expenses, month, savings.incomeCents);
    if (savings.incomeCents === null) {
      distributionBar.hidden = true;
      distributionLegend.replaceChildren();
      distributionNote.textContent =
        "Añade ingresos este mes para ver cómo se reparte el dinero.";
    } else {
      const series = buildSeries(
        shares.map((item) => ({
          category: item.category,
          cents: item.cents,
          pct: item.incomePct ?? 0,
        })),
        savings.savedCents !== null && savings.savedCents > 0
          ? { cents: savings.savedCents, pct: Math.max(0, savings.savingsPct ?? 0) }
          : null,
      );
      const totalPct = series.reduce((total, item) => total + item.pct, 0);
      const scale = totalPct > 100 ? 100 / totalPct : 1;
      // Inicio resume: las tres categorías mayores, «Resto» y el ahorro. El detalle
      // completo está en Análisis y en la etiqueta accesible de la barra.
      const summary = summarizeSeries(series, HOME_TOP_CATEGORIES);
      distributionBar.replaceChildren(
        ...summary.map((item) => {
          const segment = el("span", "stackbar__segment");
          segment.style.setProperty("--w", String(item.pct * scale));
          segment.style.setProperty("--c", item.color);
          return segment;
        }),
      );
      distributionBar.hidden = series.length === 0;
      distributionBar.setAttribute(
        "aria-label",
        series.map((item) => `${item.label} ${formatPercent(item.pct)}`).join(", "),
      );
      distributionNote.textContent = savings.isDeficit
        ? "Los gastos superan los ingresos de este mes."
        : "";
      distributionLegend.replaceChildren(
        ...summary.map((item) => {
          const entry = el(
            "li",
            item.savings ? "legend-chip legend-chip--savings" : "legend-chip",
          );
          const swatch = el("span", "legend-chip__dot");
          swatch.style.setProperty("--c", item.color);
          swatch.setAttribute("aria-hidden", "true");
          entry.append(
            swatch,
            el("span", "", item.label),
            el("strong", "", formatPercent(item.pct)),
          );
          return entry;
        }),
      );
    }
  }
}

const HOME_TOP_CATEGORIES = 3;

/**
 * Deja las `top` categorías mayores, junta las demás en «Resto» y mantiene el ahorro
 * al final. Si solo sobra una categoría, se muestra con su nombre.
 */
function summarizeSeries(series: readonly ChartSeries[], top: number): ChartSeries[] {
  const categories = series.filter((item) => !item.savings);
  const savings = series.filter((item) => item.savings);
  if (categories.length <= top + 1) return [...series];
  const rest = categories.slice(top);
  return [
    ...categories.slice(0, top),
    {
      label: `Resto (${rest.length})`,
      cents: rest.reduce((total, item) => total + item.cents, 0),
      pct: rest.reduce((total, item) => total + item.pct, 0),
      color: "var(--rest-color)",
      savings: false,
    },
    ...savings,
  ];
}

/** Pinta la pantalla Inicio del mes elegido. */
export function renderHome(state: AppState): void {
  renderHero(state);
  renderSpent(state);
  renderRecentActivity(state);
  renderHomeHighlights(state);
}
