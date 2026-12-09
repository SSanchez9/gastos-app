import {
  ChangeDetectionStrategy,
  Component,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
} from "@angular/core";
import { FormControl, FormGroup, ReactiveFormsModule } from "@angular/forms";
import { RouterLink } from "@angular/router";
import { StoreService } from "../../core/store.service";
import type { IsoDate } from "../../core/types";
import { BlobComponent } from "../../shared/blob.component";
import { getSavingsSummary } from "../../shared/calc";
import {
  centsToInputString,
  eurosToCents,
  formatDate,
  formatMonth,
  getTodayIso,
} from "../../shared/format";
import { MoneyPipe } from "../../shared/format.pipes";
import { IconComponent } from "../../shared/icon.component";
import { monthTitle, plural } from "../../shared/ui";
import { IncomeService } from "./income.service";

interface IncomeRow {
  id: string;
  title: string;
  amountCents: number;
  dateLabel: string;
  sortDate: IsoDate;
  createdAt: number;
  /** Ingreso mensual heredado (income.byMonth): solo admite cambiar el importe. */
  legacy: boolean;
}

/** Pantalla Ingresos del mes elegido. */
@Component({
  selector: "section[appIncome]",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, IconComponent, BlobComponent, MoneyPipe],
  host: { class: "app-screen", "aria-labelledby": "income-title" },
  templateUrl: "./income.component.html",
})
export class IncomeComponent {
  protected readonly store = inject(StoreService);
  private readonly incomeService = inject(IncomeService);
  private readonly injector = inject(Injector);

  protected readonly monthLabel = computed(() => monthTitle(this.store.month()));
  protected readonly totalMonth = computed(() =>
    formatMonth(this.store.month()).replace(" de ", " "),
  );
  protected readonly incomeCents = computed(
    () => getSavingsSummary(this.store.data(), this.store.month()).incomeCents,
  );

  protected readonly rows = computed<IncomeRow[]>(() => {
    const month = this.store.month();
    const data = this.store.data();
    const rows: IncomeRow[] = (data.incomeEntries ?? [])
      .filter((entry) => entry.date.slice(0, 7) === month)
      .map((entry) => ({
        id: entry.id,
        title: entry.legacySourceMonth ? "Ingreso mensual" : entry.title,
        amountCents: entry.amountCents,
        dateLabel: entry.legacySourceMonth
          ? formatMonth(entry.legacySourceMonth)
          : formatDate(entry.date),
        sortDate: entry.date,
        createdAt: entry.createdAt,
        legacy: false,
      }));
    const migratedMonths = new Set(data.migratedIncomeMonths ?? []);
    for (const [legacyMonth, amountCents] of Object.entries(data.income.byMonth)) {
      if (legacyMonth !== month || migratedMonths.has(legacyMonth)) continue;
      rows.push({
        id: `legacy-income:${legacyMonth}`,
        title: "Ingreso mensual",
        amountCents,
        dateLabel: formatMonth(legacyMonth),
        sortDate: `${legacyMonth}-01`,
        createdAt: 0,
        legacy: true,
      });
    }
    return rows.sort(
      (a, b) => b.sortDate.localeCompare(a.sortDate) || b.createdAt - a.createdAt,
    );
  });
  protected readonly countLabel = computed(() =>
    plural(this.rows().length, "ingreso", "ingresos"),
  );

  // ---------- Añadir ----------

  protected readonly addForm = new FormGroup({
    title: new FormControl("", { nonNullable: true }),
    amount: new FormControl("", { nonNullable: true }),
    date: new FormControl(getTodayIso(), { nonNullable: true }),
  });
  protected readonly addError = signal("");

  protected async add(): Promise<void> {
    const { title, amount, date } = this.addForm.getRawValue();
    const amountCents = eurosToCents(amount);
    if (amountCents === null) {
      this.addError.set("Introduce un importe válido.");
      return;
    }
    const result = await this.incomeService.addIncomeEntry({ title, amountCents, date });
    if (!result.ok) {
      this.addError.set(result.error);
      return;
    }
    this.addForm.reset({ title: "", amount: "", date: getTodayIso() });
    this.addError.set("");
  }

  // ---------- Editar dentro de la fila ----------

  protected readonly editingId = signal<string | null>(null);
  protected readonly editError = signal("");
  protected readonly saving = signal(false);
  protected readonly editForm = new FormGroup({
    title: new FormControl("", { nonNullable: true }),
    amount: new FormControl("", { nonNullable: true }),
    date: new FormControl("", { nonNullable: true }),
  });

  protected startEdit(row: IncomeRow): void {
    this.editForm.setValue({
      title: row.title,
      amount: centsToInputString(row.amountCents),
      date: row.sortDate,
    });
    this.editError.set("");
    this.editingId.set(row.id);
    this.focusAfterRender(
      `#income-edit-${row.legacy ? "amount" : "title"}-${CSS.escape(row.id)}`,
    );
  }

  protected cancelEdit(row: IncomeRow): void {
    this.editingId.set(null);
    this.focusAfterRender(`#income-edit-button-${CSS.escape(row.id)}`);
  }

  protected async save(row: IncomeRow): Promise<void> {
    const month = this.store.month();
    const entry = (this.store.data().incomeEntries ?? []).find(
      (item) => item.id === row.id,
    );
    // Guardar exige que el ingreso exista en el estado actual.
    if (!entry && row.id !== `legacy-income:${month}`) return;
    const { title, amount, date } = this.editForm.getRawValue();
    const amountCents = eurosToCents(amount);
    if (amountCents === null) {
      this.editError.set("Introduce un importe válido, por ejemplo 1.250,00.");
      return;
    }
    this.saving.set(true);
    const result = entry
      ? await this.incomeService.updateIncomeEntry(row.id, { title, amountCents, date })
      : await this.incomeService.setIncome(month, amountCents);
    this.saving.set(false);
    if (result.ok) this.editingId.set(null);
    else this.editError.set(result.error);
  }

  protected async remove(row: IncomeRow): Promise<void> {
    const month = this.store.month();
    const entry = (this.store.data().incomeEntries ?? []).find(
      (item) => item.id === row.id,
    );
    if (!entry) {
      if (row.id !== `legacy-income:${month}`) return;
      if (!window.confirm("¿Eliminar el ingreso mensual guardado este mes?")) return;
      const result = await this.incomeService.clearIncome(month);
      if (!result.ok) window.alert(result.error);
      return;
    }
    if (!window.confirm(`¿Eliminar el ingreso «${entry.title}»?`)) return;
    const result = entry.legacySourceMonth
      ? await this.incomeService.clearIncome(entry.legacySourceMonth)
      : await this.incomeService.deleteIncomeEntry(row.id);
    if (!result.ok) window.alert(result.error);
  }

  private focusAfterRender(selector: string): void {
    afterNextRender(() => document.querySelector<HTMLElement>(selector)?.focus(), {
      injector: this.injector,
    });
  }
}
