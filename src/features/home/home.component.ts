import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { RouterLink } from "@angular/router";
import { StoreService } from "../../core/store.service";
import type { CategoryKey, IsoDate } from "../../core/types";
import { BlobComponent, CategoryBlobComponent } from "../../shared/blob.component";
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
import { DayHeadingPipe, MoneyPipe, PctPipe } from "../../shared/format.pipes";
import { HeroAmountDirective } from "../../shared/hero-amount.directive";
import { IconComponent } from "../../shared/icon.component";
import { buildSeries, groupByDay, monthName } from "../../shared/ui";
import type { ChartSeries } from "../../shared/ui";
import { BUDGET_LEVEL_CLASSES, budgetLevel } from "../budget/budget";
import { dueDateOf, isRegisteredIn } from "../recurring/recurring";

type Trend = "up" | "down" | "flat" | "none";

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

const HOME_TOP_CATEGORIES = 3;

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

/** Pantalla Inicio: ahorro del mes, planificación, reparto y últimos movimientos. */
@Component({
  selector: "section[appHome]",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    IconComponent,
    BlobComponent,
    CategoryBlobComponent,
    HeroAmountDirective,
    MoneyPipe,
    PctPipe,
    DayHeadingPipe,
  ],
  host: {
    class: "app-screen app-screen--home",
    "aria-labelledby": "home-title",
  },
  templateUrl: "./home.component.html",
})
export class HomeComponent {
  private readonly store = inject(StoreService);

  private readonly month = this.store.month;
  protected readonly savings = computed(() =>
    getSavingsSummary(this.store.data(), this.month()),
  );
  protected readonly spentCents = computed(() =>
    sumCents(expensesOfMonth(this.store.data().expenses, this.month())),
  );

  // ---------- Tarjeta principal ----------

  protected readonly heroTitle = computed(() => {
    const savings = this.savings();
    const name = monthName(this.month());
    if (savings.savedCents === null) return `Ahorro de ${name}`;
    return savings.isDeficit
      ? `En ${name} has gastado de más`
      : `En ${name} has ahorrado`;
  });
  protected readonly balanceNote = computed(() => {
    const savings = this.savings();
    if (savings.savedCents === null) return "Registra tus ingresos para ver tu balance.";
    return savings.isDeficit ? "Este mes has gastado más de lo que ingresaste." : "";
  });
  protected readonly comparison = computed(() =>
    describeComparison(
      compareWithPreviousMonth(this.store.data().expenses, this.month()),
    ),
  );

  // ---------- Últimos movimientos ----------

  protected readonly recentDays = computed(() => {
    const month = this.month();
    const data = this.store.data();
    const items: DayItem[] = data.expenses
      .filter((expense) => expense.date.slice(0, 7) === month)
      .map((expense) => {
        const name = this.store.category(expense.category).name;
        return {
          id: expense.id,
          date: expense.date,
          createdAt: expense.createdAt,
          title: expense.note || name,
          subtitle: expense.note ? name : "Sin nota",
          amountCents: expense.amountCents,
          income: false,
          category: expense.category,
        };
      });
    for (const entry of data.incomeEntries ?? []) {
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
    for (const [incomeMonth, amountCents] of Object.entries(data.income.byMonth)) {
      if (incomeMonth !== month || (data.migratedIncomeMonths ?? []).includes(month))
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
    return groupByDay(recent);
  });

  // ---------- Presupuesto ----------

  protected readonly budget = computed(() => {
    const month = this.month();
    const budget = this.store.data().budgets?.[month] ?? null;
    if (budget === null) return null;
    const spent = this.spentCents();
    const usedPct =
      budget > 0 ? Math.min(100, (spent / budget) * 100) : spent > 0 ? 100 : 0;
    const remaining = Math.max(0, budget - spent);
    const daily = dailyBudgetAllowance(remaining, month, getTodayIso());
    return {
      value: `Quedan ${formatMoney(remaining)}`,
      note:
        daily === null
          ? `Has usado el ${formatPercent(usedPct)} de ${formatMoney(budget)}`
          : `Unos ${formatMoney(daily)} al día hasta fin de mes`,
      usedPct,
      roundedPct: Math.round(usedPct),
      valueText: `${formatPercent(usedPct)} del presupuesto utilizado`,
      levelClass: BUDGET_LEVEL_CLASSES[budgetLevel(spent, budget)],
    };
  });

  // ---------- Próximo gasto fijo ----------

  protected readonly nextRecurring = computed(() => {
    const state = this.store.state();
    const month = this.month();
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
    const nextMonthFirst =
      upcoming === undefined && pending === undefined && month >= todayMonth
        ? [...recurring].sort((a, b) => a.dayOfMonth - b.dayOfMonth)[0]
        : undefined;
    const next = upcoming ?? pending ?? nextMonthFirst;
    if (next === undefined) {
      return {
        found: false as const,
        name:
          recurring.length === 0 ? "Sin gastos fijos activos" : "Sin pagos pendientes",
      };
    }
    const dueDate = dueDateOf(
      next === nextMonthFirst ? shiftMonth(month, 1) : month,
      next.dayOfMonth,
    );
    const [day = "", shortMonth = ""] = formatDate(dueDate).split(" ");
    return {
      found: true as const,
      name: next.name,
      amountCents: next.amountCents,
      date:
        next === pending
          ? `Pendiente desde el ${formatDate(dueDate)}`
          : `Se cargará el ${formatDate(dueDate)}`,
      day,
      shortMonth,
    };
  });

  // ---------- Meta de ahorro ----------

  protected readonly goal = computed(() => {
    const goals = this.store.data().goals ?? [];
    const goal = goals.find((item) => item.savedCents < item.targetCents) ?? goals[0];
    if (goal === undefined) return null;
    const progress = Math.min(100, (goal.savedCents / goal.targetCents) * 100);
    return {
      name: goal.name,
      note: `${formatMoney(goal.savedCents)} de ${formatMoney(goal.targetCents)}`,
      progress,
      roundedPct: Math.round(progress),
      valueText: `${formatPercent(progress)} completado`,
    };
  });

  // ---------- Reparto del ingreso ----------

  protected readonly distribution = computed(() => {
    const month = this.month();
    const savings = this.savings();
    if (savings.incomeCents === null) return null;
    const shares = categoryIncomeShares(
      this.store.data().expenses,
      month,
      savings.incomeCents,
    );
    const series = buildSeries(
      shares.map((item) => ({
        category: item.category,
        cents: item.cents,
        pct: item.incomePct ?? 0,
      })),
      savings.savedCents !== null && savings.savedCents > 0
        ? { cents: savings.savedCents, pct: Math.max(0, savings.savingsPct ?? 0) }
        : null,
      (id) => this.store.category(id),
    );
    const totalPct = series.reduce((total, item) => total + item.pct, 0);
    // Inicio resume: las tres categorías mayores, «Resto» y el ahorro. El detalle
    // completo está en Análisis y en la etiqueta accesible de la barra.
    return {
      series,
      summary: summarizeSeries(series, HOME_TOP_CATEGORIES),
      scale: totalPct > 100 ? 100 / totalPct : 1,
      ariaLabel: series
        .map((item) => `${item.label} ${formatPercent(item.pct)}`)
        .join(", "),
      note: savings.isDeficit ? "Los gastos superan los ingresos de este mes." : "",
    };
  });
}
