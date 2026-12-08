// Pipes de formato para las plantillas. Solo envuelven format.ts, que sigue siendo el
// único sitio donde se formatean importes, fechas y porcentajes.
import { Pipe } from "@angular/core";
import type { PipeTransform } from "@angular/core";
import type { IsoDate, MonthKey } from "../core/types";
import {
  formatCompactMoney,
  formatDate,
  formatDayHeading,
  formatMoney,
  formatMonth,
  formatPercent,
  getTodayIso,
} from "./format";

/** 171727 → «1.717,27 €»; null → «—». */
@Pipe({ name: "money" })
export class MoneyPipe implements PipeTransform {
  transform(cents: number | null | undefined): string {
    return cents === null || cents === undefined ? "—" : formatMoney(cents);
  }
}

/** Con signo: «+150,00 €» o «−20,00 €». */
@Pipe({ name: "signedMoney" })
export class SignedMoneyPipe implements PipeTransform {
  transform(cents: number): string {
    return `${cents < 0 ? "−" : "+"}${formatMoney(Math.abs(cents))}`;
  }
}

/** Cifra corta para los gráficos: «1,2 mil €». */
@Pipe({ name: "compactMoney" })
export class CompactMoneyPipe implements PipeTransform {
  transform(cents: number): string {
    return formatCompactMoney(cents);
  }
}

/** 42.5 → «42,5 %»; null → «—». */
@Pipe({ name: "pct" })
export class PctPipe implements PipeTransform {
  transform(percent: number | null | undefined): string {
    return percent === null || percent === undefined ? "—" : formatPercent(percent);
  }
}

/** "2026-11-05" → «5 nov». */
@Pipe({ name: "shortDate" })
export class ShortDatePipe implements PipeTransform {
  transform(date: IsoDate): string {
    return formatDate(date);
  }
}

/** "2026-11-05" → «Hoy», «Ayer» o «Miércoles, 5 de noviembre». */
@Pipe({ name: "dayHeading" })
export class DayHeadingPipe implements PipeTransform {
  transform(date: IsoDate): string {
    return formatDayHeading(date, getTodayIso());
  }
}

/** "2026-11" → «noviembre de 2026». */
@Pipe({ name: "month" })
export class MonthPipe implements PipeTransform {
  transform(month: MonthKey): string {
    return formatMonth(month);
  }
}
