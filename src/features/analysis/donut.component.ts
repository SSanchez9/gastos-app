import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  input,
  viewChild,
} from "@angular/core";
import { formatMoney, formatPercent } from "../../shared/format";
import { PctPipe } from "../../shared/format.pipes";
import type { ChartSeries } from "../../shared/ui";

const SIZE = 200;
const CENTER = SIZE / 2;
const RADIUS = 70;
const STROKE = 36;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

interface Slice {
  series: ChartSeries;
  label: string;
  title: string;
  dasharray: string;
  dashoffset: number;
}

/**
 * Anillo del reparto del mes: `<div class="chart" appDonut [series]="…">`.
 * Cada porción es un círculo cuyo trazo se corta con stroke-dasharray, así un único
 * 100 % se dibuja sin casos especiales. Con ratón o foco se ve su detalle.
 */
@Component({
  selector: "div[appDonut]",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PctPipe],
  host: { class: "chart", id: "chart" },
  template: `
    @if (series().length === 0 && empty()) {
      <p class="empty">{{ empty() }}</p>
    } @else {
      <svg
        [attr.viewBox]="'0 0 ' + size + ' ' + size"
        class="chart__svg"
        role="group"
        aria-label="Gastos y ahorro por categoría. Enfoca o señala una sección para ver sus datos."
      >
        <svg:circle
          [attr.cx]="center"
          [attr.cy]="center"
          [attr.r]="radius"
          fill="none"
          [attr.stroke-width]="stroke"
          class="chart__track"
        />
        <!-- Gira -90º para que la primera porción empiece arriba. -->
        <svg:g [attr.transform]="'rotate(-90 ' + center + ' ' + center + ')'">
          @for (slice of slices(); track slice.series.label) {
            <svg:circle
              [attr.cx]="center"
              [attr.cy]="center"
              [attr.r]="radius"
              fill="none"
              [attr.stroke]="slice.series.color"
              [attr.stroke-width]="stroke"
              [attr.stroke-dasharray]="slice.dasharray"
              [attr.stroke-dashoffset]="slice.dashoffset"
              class="chart__slice"
              tabindex="0"
              role="img"
              [attr.aria-label]="slice.label"
              aria-describedby="chart-donut-tooltip"
              (pointerenter)="onPointer($event, slice)"
              (pointermove)="onPointer($event, slice)"
              (pointerleave)="onPointerLeave($event)"
              (focus)="onFocus($event, slice)"
              (blur)="hideTooltip()"
            >
              <svg:title>{{ slice.title }}</svg:title>
            </svg:circle>
          }
        </svg:g>
        <svg:text [attr.x]="center" [attr.y]="center - 2" class="chart__center-value">
          {{ savingsPct() | pct }}
        </svg:text>
        <svg:text [attr.x]="center" [attr.y]="center + 16" class="chart__center-label">
          ahorro
        </svg:text>
      </svg>
      <!-- El texto y la posición se escriben a mano: hay que medirlo para colocarlo. -->
      <span
        #tooltip
        class="chart__tooltip"
        id="chart-donut-tooltip"
        role="tooltip"
        hidden
      ></span>
    }
  `,
})
export class DonutComponent {
  readonly series = input.required<ChartSeries[]>();
  readonly savingsPct = input.required<number | null>();
  /** Texto cuando no hay datos; vacío para pintar el anillo. */
  readonly empty = input("");

  protected readonly size = SIZE;
  protected readonly center = CENTER;
  protected readonly radius = RADIUS;
  protected readonly stroke = STROKE;

  private readonly host: HTMLElement = inject(ElementRef).nativeElement;
  private readonly tooltip = viewChild<ElementRef<HTMLSpanElement>>("tooltip");

  protected readonly slices = computed<Slice[]>(() => {
    const series = this.series();
    const gap = series.length > 1 ? 2 : 0;
    let offset = 0;
    return series.map((item) => {
      const length = (item.pct / 100) * CIRCUMFERENCE;
      const visible = Math.max(0, length - gap);
      const slice: Slice = {
        series: item,
        label: `${item.label}: ${formatMoney(item.cents)}, ${formatPercent(item.pct)}`,
        title: `${item.label}: ${formatMoney(item.cents)} (${formatPercent(item.pct)})`,
        dasharray: `${visible} ${CIRCUMFERENCE - visible}`,
        dashoffset: -offset,
      };
      offset += length;
      return slice;
    });
  });

  protected onPointer(event: PointerEvent, slice: Slice): void {
    if (event.pointerType !== "mouse") return;
    const rect = this.host.getBoundingClientRect();
    this.showTooltip(slice, event.clientX - rect.left, event.clientY - rect.top);
  }

  protected onPointerLeave(event: PointerEvent): void {
    if (event.pointerType === "mouse") this.hideTooltip();
  }

  protected onFocus(event: FocusEvent, slice: Slice): void {
    if (!(event.target instanceof Element)) return;
    const circleRect = event.target.getBoundingClientRect();
    const hostRect = this.host.getBoundingClientRect();
    this.showTooltip(
      slice,
      circleRect.left + circleRect.width / 2 - hostRect.left,
      circleRect.top + circleRect.height / 2 - hostRect.top,
    );
  }

  protected hideTooltip(): void {
    const tooltip = this.tooltip()?.nativeElement;
    if (tooltip) tooltip.hidden = true;
  }

  /** Coloca el detalle junto al puntero sin que se salga del gráfico. */
  private showTooltip(slice: Slice, x: number, y: number): void {
    const tooltip = this.tooltip()?.nativeElement;
    if (!tooltip) return;
    tooltip.textContent = slice.label;
    tooltip.hidden = false;
    const padding = 8;
    const halfWidth = tooltip.offsetWidth / 2;
    const safeX = Math.min(
      this.host.clientWidth - halfWidth - padding,
      Math.max(halfWidth + padding, x),
    );
    tooltip.style.left = `${safeX}px`;
    tooltip.style.top = `${Math.max(tooltip.offsetHeight + padding, y)}px`;
  }
}
