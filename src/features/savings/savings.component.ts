import type { ElementRef } from "@angular/core";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
  viewChild,
} from "@angular/core";
import { FormControl, FormGroup, ReactiveFormsModule } from "@angular/forms";
import { RouterLink } from "@angular/router";
import { StoreService } from "../../core/store.service";
import type { MonthKey, SavingsAdjustment } from "../../core/types";
import { BackdropCloseDirective } from "../../shared/backdrop-close.directive";
import { BlobComponent } from "../../shared/blob.component";
import { lastSixMonthsSavingsTotals } from "../../shared/calc";
import {
  centsToInputString,
  eurosToCents,
  formatCompactMoney,
  formatDate,
  formatMoney,
  formatMonth,
  formatPercent,
  getTodayIso,
  shiftMonth,
} from "../../shared/format";
import { MoneyPipe, MonthPipe, SignedMoneyPipe } from "../../shared/format.pipes";
import { HeroAmountDirective } from "../../shared/hero-amount.directive";
import { IconComponent } from "../../shared/icon.component";
import { MonthColumnsComponent } from "../../shared/month-columns.component";
import { ToastService } from "../../shared/toast.service";
import { capitalize, joinWithAnd, monthName } from "../../shared/ui";
import { adjustmentValue, getSavingsOverview } from "./savings";
import type { SavingsHistoryMonth } from "./savings";
import { SavingsService } from "./savings.service";

function signedMoney(cents: number): string {
  return `${cents < 0 ? "−" : "+"}${formatMoney(Math.abs(cents))}`;
}

// Igual que las columnas de «Lo que te sobra cada mes».
const shortMonth = new Intl.DateTimeFormat("es-ES", { month: "short" });

function monthDate(month: MonthKey): Date {
  return new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1);
}

/** Pantalla Ahorro: total, cómo ha crecido, lo que sobra cada mes, metas y ajustes. */
@Component({
  selector: "section[appSavings]",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    RouterLink,
    IconComponent,
    BlobComponent,
    BackdropCloseDirective,
    HeroAmountDirective,
    MonthColumnsComponent,
    MoneyPipe,
    MonthPipe,
    SignedMoneyPipe,
  ],
  host: { class: "app-screen", "aria-labelledby": "savings-title" },
  templateUrl: "./savings.component.html",
})
export class SavingsComponent {
  protected readonly store = inject(StoreService);
  private readonly savingsService = inject(SavingsService);
  private readonly toasts = inject(ToastService);

  private readonly adjustmentDialog =
    viewChild.required<ElementRef<HTMLDialogElement>>("adjustmentDialog");
  private readonly baseDialog =
    viewChild.required<ElementRef<HTMLDialogElement>>("baseDialog");

  protected readonly overview = computed(() =>
    getSavingsOverview(this.store.data(), this.store.month()),
  );
  protected readonly months = computed(() =>
    lastSixMonthsSavingsTotals(this.store.data(), this.store.month()),
  );

  // ---------- Tarjeta principal ----------

  protected readonly heroCents = computed(() => {
    const overview = this.overview();
    return overview === null || overview.beforeBase ? null : overview.totalCents;
  });

  protected readonly heroNote = computed(() => {
    const overview = this.overview();
    const month = this.store.month();
    if (overview === null)
      return "Indica cuánto tenías ahorrado y desde qué mes: a partir de ahí se suma lo que te sobra cada mes.";
    if (overview.beforeBase)
      return `Tu ahorro empieza a contar en ${formatMonth(overview.baseMonth)}.`;
    const { openMonth } = overview;
    return openMonth !== null && openMonth >= overview.baseMonth && openMonth <= month
      ? `Lo de ${monthName(openMonth)} se sumará cuando apuntes el sueldo de ${monthName(shiftMonth(openMonth, 1))}.`
      : "Se calcula solo, mes a mes.";
  });

  /** Pastilla con lo que sobra en el mes elegido. */
  protected readonly monthChip = computed(() => {
    const overview = this.overview();
    const month = this.store.month();
    if (overview === null || overview.beforeBase) return { text: "", trend: "" };
    if (overview.monthSurplusCents === null)
      return { text: `${capitalize(monthName(month))}: sin sueldo apuntado`, trend: "" };
    // En el mes en curso la nota de arriba explica cuándo se suma; la pastilla queda corta.
    const when = month === overview.openMonth ? "por sumar" : `en ${monthName(month)}`;
    return {
      text: `${signedMoney(overview.monthSurplusCents)} ${when}`,
      trend: overview.monthSurplusCents < 0 ? "hero-chip--down" : "hero-chip--up",
    };
  });

  // ---------- Cómo ha crecido ----------

  /** Línea del total al final de cada mes, con el importe bajo cada mes. */
  protected readonly growth = computed(() => {
    const history = this.overview()?.history ?? null;
    const points = (history ?? []).filter(
      (item): item is SavingsHistoryMonth & { totalCents: number } =>
        item.totalCents !== null,
    );
    if (history === null || points.length < 2) {
      return {
        chart: null,
        meta: "Total al final de cada mes",
        empty:
          history === null
            ? "Cuando indiques tu ahorro inicial, aquí verás cómo crece."
            : "Verás cómo crece cuando lleves al menos dos meses.",
      };
    }
    const values = points.map((item) => item.totalCents);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const range = max - min;
    const x = (month: MonthKey): number =>
      (history.findIndex((item) => item.month === month) + 0.5) * 20;
    // Margen arriba y abajo para que la línea no toque los bordes.
    const y = (cents: number): number =>
      range === 0 ? 50 : 90 - ((cents - min) / range) * 80;
    const line = points
      .map(
        (item, index) =>
          `${index === 0 ? "M" : "L"}${x(item.month)} ${y(item.totalCents).toFixed(1)}`,
      )
      .join(" ");
    const first = points[0]!;
    const last = points.at(-1)!;
    return {
      // Resumen que anima: cuánto ha crecido desde el primer mes del gráfico.
      meta: `${signedMoney(last.totalCents - first.totalCents)} desde ${monthName(first.month)}`,
      empty: "",
      chart: {
        line,
        area: `${line} L${x(last.month)} 100 L${x(first.month)} 100 Z`,
        ariaLabel: `Total ahorrado: ${formatMoney(first.totalCents)} a final de ${formatMonth(first.month)} y ${formatMoney(last.totalCents)} a final de ${formatMonth(last.month)}.`,
        labels: history.map((item) => ({
          month: item.month,
          current: item === last,
          name: shortMonth.format(monthDate(item.month)).replace(".", ""),
          // Cifra solo en el primer y el último mes: la línea ya enseña el camino y así
          // las etiquetas no se amontonan en el móvil.
          value:
            item === first || item === last
              ? formatCompactMoney(item.totalCents ?? 0)
              : item.totalCents === null
                ? "—"
                : "",
        })),
      },
    };
  });

  protected readonly missingText = computed(() => {
    const overview = this.overview();
    const missing = overview?.beforeBase ? [] : (overview?.missingIncomeMonths ?? []);
    if (missing.length === 0) return "";
    return `${capitalize(joinWithAnd(missing.map(monthName)))} ${missing.length === 1 ? "no cuenta" : "no cuentan"}: falta el sueldo.`;
  });

  // ---------- De dónde sale ----------

  protected readonly breakdown = computed(() => {
    const overview = this.overview();
    if (overview === null) return [];
    const months = overview.countedMonths;
    return [
      {
        label: `Ahorro inicial · ${formatMonth(overview.baseMonth)}`,
        value: formatMoney(overview.baseCents),
        total: false,
      },
      {
        label: `Lo que sobró (${months} ${months === 1 ? "mes" : "meses"})`,
        value: signedMoney(overview.surplusCents),
        total: false,
      },
      {
        label: "Entradas y salidas",
        value: signedMoney(overview.adjustmentsCents),
        total: false,
      },
      {
        label: "= Total",
        value: overview.beforeBase ? "—" : formatMoney(overview.totalCents),
        total: true,
      },
    ];
  });

  // ---------- Metas ----------

  protected readonly goals = computed(() =>
    (this.store.data().goals ?? []).map((goal) => {
      const progress = Math.min(100, (goal.savedCents / goal.targetCents) * 100);
      return {
        id: goal.id,
        name: goal.name,
        savedCents: goal.savedCents,
        targetCents: goal.targetCents,
        progress: `${progress}%`,
        rounded: Math.round(progress),
        pct: formatPercent(Math.round(progress)),
      };
    }),
  );

  // ---------- Entradas y salidas ----------

  protected readonly adjustments = computed(() => {
    const savings = this.store.data().savings;
    if (savings === undefined) return null;
    return {
      base: savings,
      rows: [...savings.adjustments]
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)
        .map((adjustment) => ({
          adjustment,
          incoming: adjustment.kind === "in",
          value: adjustmentValue(adjustment),
          meta: [
            formatDate(adjustment.date),
            adjustment.date.slice(0, 7) < savings.baseMonth
              ? "No cuenta: es anterior a tu ahorro inicial"
              : "",
          ]
            .filter(Boolean)
            .join(" · "),
        })),
    };
  });

  // ---------- Ventana: entrada o salida del ahorro ----------

  protected readonly adjustmentForm = new FormGroup({
    amount: new FormControl("", { nonNullable: true }),
    title: new FormControl("", { nonNullable: true }),
    date: new FormControl(getTodayIso(), { nonNullable: true }),
  });
  protected readonly adjustmentKind = signal<"in" | "out">("in");
  protected readonly editingAdjustmentId = signal<string | null>(null);
  protected readonly adjustmentError = signal("");

  protected openAdjustment(id: string | null): void {
    const adjustment: SavingsAdjustment | undefined =
      id === null
        ? undefined
        : this.store.data().savings?.adjustments.find((item) => item.id === id);
    if (id !== null && adjustment === undefined) return;
    this.editingAdjustmentId.set(adjustment?.id ?? null);
    this.adjustmentError.set("");
    this.adjustmentKind.set(adjustment?.kind ?? "in");
    this.adjustmentForm.setValue({
      amount: adjustment ? centsToInputString(adjustment.amountCents) : "",
      title: adjustment?.title ?? "",
      date: adjustment?.date ?? getTodayIso(),
    });
    this.adjustmentDialog().nativeElement.showModal();
  }

  protected async saveAdjustment(): Promise<void> {
    this.adjustmentError.set("");
    const { amount, title, date } = this.adjustmentForm.getRawValue();
    const amountCents = eurosToCents(amount);
    if (amountCents === null) {
      this.adjustmentError.set("Introduce un importe válido, por ejemplo 150,00.");
      return;
    }
    const values = { kind: this.adjustmentKind(), title, amountCents, date };
    const editing = this.editingAdjustmentId();
    const result =
      editing === null
        ? await this.savingsService.addSavingsAdjustment(values)
        : await this.savingsService.updateSavingsAdjustment(editing, values);
    if (!result.ok) {
      this.adjustmentError.set(result.error);
      return;
    }
    this.adjustmentDialog().nativeElement.close();
    this.toasts.show(editing === null ? "Apuntado en tu ahorro." : "Cambios guardados.");
  }

  protected async deleteAdjustment(): Promise<void> {
    const id = this.editingAdjustmentId();
    if (id === null) return;
    if (!window.confirm("¿Borrar esta entrada o salida? Dejará de contar en tu ahorro."))
      return;
    const result = await this.savingsService.deleteSavingsAdjustment(id);
    if (!result.ok) {
      this.adjustmentError.set(result.error);
      return;
    }
    this.adjustmentDialog().nativeElement.close();
    this.toasts.show("Borrado de tu ahorro.");
  }

  // ---------- Ventana: ahorro inicial ----------

  protected readonly baseForm = new FormGroup({
    amount: new FormControl("", { nonNullable: true }),
    month: new FormControl("", { nonNullable: true }),
  });
  protected readonly baseError = signal("");

  protected openBase(): void {
    const savings = this.store.data().savings;
    this.baseError.set("");
    this.baseForm.setValue({
      amount: savings ? centsToInputString(savings.baseCents) : "",
      month: savings?.baseMonth ?? this.store.month(),
    });
    this.baseDialog().nativeElement.showModal();
  }

  protected async saveBase(): Promise<void> {
    this.baseError.set("");
    const { amount, month } = this.baseForm.getRawValue();
    const baseCents = eurosToCents(amount);
    if (baseCents === null) {
      this.baseError.set("Introduce un importe válido, por ejemplo 8.000,00.");
      return;
    }
    const result = await this.savingsService.setSavingsBase(baseCents, month);
    if (!result.ok) {
      this.baseError.set(result.error);
      return;
    }
    this.baseDialog().nativeElement.close();
    this.toasts.show("Ahorro base guardado.");
  }
}
