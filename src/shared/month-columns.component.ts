import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  input,
  signal,
} from "@angular/core";
import type { lastSixMonthsSavingsTotals } from "./calc";
import { formatCompactMoney, formatMoney, formatMonth } from "./format";

type MonthTotals = ReturnType<typeof lastSixMonthsSavingsTotals>;

const monthLabel = new Intl.DateTimeFormat("es-ES", { month: "short" });

interface Column {
  month: string;
  current: boolean;
  label: string;
  ariaLabel: string;
  tooltip: string;
  amount: string;
  barClass: string;
  height: number;
}

/**
 * Columnas de lo que sobra cada mes (Análisis y Ahorro):
 * `<div class="month-chart" appMonthColumns [months]="…" idPrefix="…"></div>`.
 * En pantallas táctiles, tocar una columna abre su detalle; con teclado, Intro o
 * Espacio. Escape o tocar fuera lo cierran.
 */
@Component({
  selector: "div[appMonthColumns]",
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    "(document:pointerdown)": "onDocumentPointerDown($event)",
    "(document:keydown.escape)": "open.set(null)",
  },
  template: `
    @for (column of columns(); track column.month; let index = $index) {
      <button
        type="button"
        class="month-chart__item"
        [class.month-chart__item--current]="column.current"
        [style.--i]="index"
        [attr.aria-expanded]="open() === column.month"
        [attr.aria-label]="column.ariaLabel"
        [attr.aria-describedby]="idPrefix() + '-' + column.month"
        (pointerdown)="onColumnPointerDown($event, column.month)"
        (click)="onColumnClick($event, column.month)"
      >
        <span class="month-chart__amount" aria-hidden="true">{{ column.amount }}</span>
        <span class="month-chart__track" aria-hidden="true"
          ><span [class]="column.barClass" [style.height.%]="column.height"></span
        ></span>
        <span class="month-chart__label" aria-hidden="true">{{ column.label }}</span>
        <span
          class="month-chart__tooltip"
          role="tooltip"
          [id]="idPrefix() + '-' + column.month"
          >{{ column.tooltip }}</span
        >
      </button>
    }
  `,
})
export class MonthColumnsComponent {
  readonly months = input.required<MonthTotals>();
  /** Distingue los tooltips de cada gráfico. */
  readonly idPrefix = input.required<string>();

  private readonly host: HTMLElement = inject(ElementRef).nativeElement;
  protected readonly open = signal<string | null>(null);

  protected readonly columns = computed<Column[]>(() => {
    const months = this.months();
    const maximum = Math.max(...months.map((item) => Math.abs(item.savedCents ?? 0)), 0);
    return months.map((item, index) => {
      const date = new Date(
        Number(item.month.slice(0, 4)),
        Number(item.month.slice(5, 7)) - 1,
        1,
      );
      const savedText =
        item.savedCents === null
          ? "Sin sueldo"
          : item.savedCents < 0
            ? `Déficit ${formatMoney(-item.savedCents)}`
            : `Ahorraste ${formatMoney(item.savedCents)}`;
      const tooltip = `Gastaste ${formatMoney(item.spentCents)} · ${savedText}`;
      return {
        month: item.month,
        current: index === months.length - 1,
        label: monthLabel.format(date).replace(".", ""),
        ariaLabel: `${formatMonth(item.month)}. ${tooltip}`,
        tooltip,
        amount: item.savedCents === null ? "—" : formatCompactMoney(item.savedCents),
        barClass:
          item.savedCents === null
            ? "month-chart__bar month-chart__bar--unknown"
            : item.savedCents < 0
              ? "month-chart__bar month-chart__bar--negative"
              : "month-chart__bar",
        height:
          maximum === 0 || item.savedCents === null
            ? 0
            : (Math.abs(item.savedCents) / maximum) * 100,
      };
    });
  });

  private toggle(month: string): void {
    this.open.update((current) => (current === month ? null : month));
  }

  protected onColumnPointerDown(event: PointerEvent, month: string): void {
    if (event.pointerType !== "touch") return;
    event.preventDefault();
    this.toggle(month);
  }

  /** Con teclado (`detail` 0) el clic abre o cierra el detalle. */
  protected onColumnClick(event: MouseEvent, month: string): void {
    if (event.detail !== 0) return;
    this.toggle(month);
  }

  protected onDocumentPointerDown(event: PointerEvent): void {
    if (
      event.pointerType === "touch" &&
      event.target instanceof Node &&
      !this.host.contains(event.target)
    )
      this.open.set(null);
  }
}
