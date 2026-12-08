import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { StoreService } from "../../core/store.service";
import type { CategoryKey } from "../../core/types";
import {
  categoryIncomeShares,
  expensesOfMonth,
  getChartData,
  getSavingsSummary,
  lastSixMonthsSavingsTotals,
  sumCents,
} from "../../shared/calc";
import { formatMonth } from "../../shared/format";
import { MoneyPipe, MonthPipe, PctPipe } from "../../shared/format.pipes";
import { IconComponent } from "../../shared/icon.component";
import { MonthColumnsComponent } from "../../shared/month-columns.component";
import { buildSeries, categoryColor } from "../../shared/ui";
import { DonutComponent } from "./donut.component";

/** Pantalla Análisis: reparto del sueldo, ahorro de los últimos meses y desglose. */
@Component({
  selector: "section[appAnalysis]",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IconComponent,
    DonutComponent,
    MonthColumnsComponent,
    MoneyPipe,
    PctPipe,
    MonthPipe,
  ],
  host: { class: "app-screen", "aria-labelledby": "analysis-title" },
  templateUrl: "./analysis.component.html",
})
export class AnalysisComponent {
  protected readonly store = inject(StoreService);

  private readonly chart = computed(() =>
    getChartData(this.store.data(), this.store.month()),
  );
  protected readonly savings = computed(() =>
    getSavingsSummary(this.store.data(), this.store.month()),
  );
  protected readonly months = computed(() =>
    lastSixMonthsSavingsTotals(this.store.data(), this.store.month()),
  );

  /** Porciones del mes con el color de cada categoría; el ahorro al final. */
  protected readonly series = computed(() => {
    const chart = this.chart();
    if (chart.kind === "empty") return [];
    const expenses: { category: CategoryKey; cents: number; pct: number }[] = [];
    let savings: { cents: number; pct: number } | null = null;
    for (const slice of chart.slices) {
      if (slice.key === "ahorro") savings = { cents: slice.cents, pct: slice.pct };
      else expenses.push({ category: slice.key, cents: slice.cents, pct: slice.pct });
    }
    return buildSeries(expenses, savings, (id) => this.store.category(id));
  });

  protected readonly emptyChart = computed(() =>
    this.chart().kind === "empty"
      ? "Aún no hay datos este mes. Añade gastos y registra el sueldo para ver el gráfico."
      : "",
  );

  protected readonly chartNote = computed(() => {
    switch (this.chart().kind) {
      case "empty":
        return "";
      case "income":
        return `Reparto del sueldo de ${formatMonth(this.store.month())}.`;
      case "deficit":
        return "Los gastos superan los ingresos del mes.";
      default:
        return "Registra el sueldo para calcular el porcentaje de ahorro.";
    }
  });

  protected readonly breakdownTotal = computed(() =>
    sumCents(expensesOfMonth(this.store.data().expenses, this.store.month())),
  );

  /** Desglose por categoría: lo gastado en cada una y su parte del sueldo. */
  protected readonly breakdown = computed(() => {
    const totals = categoryIncomeShares(
      this.store.data().expenses,
      this.store.month(),
      this.savings().incomeCents,
    );
    const maxCents = Math.max(0, ...totals.map((item) => item.cents));
    return totals.map((item) => {
      const info = this.store.category(item.category);
      return {
        category: item.category,
        name: info.name,
        icon: info.icon,
        cents: item.cents,
        pct: item.incomePct,
        width: `${maxCents > 0 ? (item.cents / maxCents) * 100 : 0}%`,
        color: categoryColor(info),
      };
    });
  });
}
