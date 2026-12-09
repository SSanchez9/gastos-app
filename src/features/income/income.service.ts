import { Injectable, inject } from "@angular/core";
import { StoreService } from "../../core/store.service";
import type { IncomeEntry, MonthKey, Result } from "../../core/types";
import { validateAmount } from "../../core/validate";
import { RepositoryService } from "../../firebase/repository.service";
import { createLegacyIncomeMigration } from "../../shared/calc";
import { isValidIsoDate, isValidMonthKey } from "../../shared/format";

/** Escrituras de Ingresos: sueldo de cada mes e ingresos con título. */
@Injectable({ providedIn: "root" })
export class IncomeService {
  private readonly store = inject(StoreService);
  private readonly repository = inject(RepositoryService);

  async setIncome(month: MonthKey, cents: number): Promise<Result<number>> {
    const writable = this.store.requireWritable();
    if (!writable.ok) return writable;

    if (!isValidMonthKey(month)) return { ok: false, error: "El mes no es válido." };
    const checked = validateAmount(cents);
    if (!checked.ok) return checked;

    const saved = await this.repository.saveMonthlyIncome(writable.value, month, cents);
    if (!saved.ok) return saved;
    const { data } = this.store.state();
    if ((data.migratedIncomeMonths ?? []).includes(month)) {
      const entryId = `legacy-income:${month}`;
      const incomeEntries = (data.incomeEntries ?? []).map((entry) =>
        entry.id === entryId
          ? { ...entry, amountCents: cents, updatedAt: Date.now() }
          : entry,
      );
      const settingsSaved = await this.store.saveFinancialSettings({ incomeEntries });
      if (!settingsSaved.ok) return settingsSaved;
    }
    return checked;
  }

  async clearIncome(month: MonthKey): Promise<Result<null>> {
    const writable = this.store.requireWritable();
    if (!writable.ok) return writable;
    const deleted = await this.repository.deleteMonthlyIncome(writable.value, month);
    if (!deleted.ok) return deleted;
    const { data } = this.store.state();
    if ((data.migratedIncomeMonths ?? []).includes(month)) {
      return this.store.saveFinancialSettings({
        incomeEntries: (data.incomeEntries ?? []).filter(
          (entry) => entry.id !== `legacy-income:${month}`,
        ),
        migratedIncomeMonths: (data.migratedIncomeMonths ?? []).filter(
          (item) => item !== month,
        ),
      });
    }
    return deleted;
  }

  async addIncomeEntry(
    input: Omit<IncomeEntry, "id" | "createdAt" | "updatedAt">,
  ): Promise<Result<IncomeEntry>> {
    const writable = this.store.requireWritable();
    if (!writable.ok) return writable;
    const title = input.title.trim();
    if (
      !title ||
      title.length > 80 ||
      !Number.isSafeInteger(input.amountCents) ||
      input.amountCents <= 0 ||
      !isValidIsoDate(input.date)
    )
      return { ok: false, error: "Revisa el título, el importe y la fecha del ingreso." };
    const now = Date.now();
    const entry: IncomeEntry = {
      ...input,
      title,
      id: crypto.randomUUID(),
      createdAt: now,
      updatedAt: now,
    };
    const saved = await this.store.saveFinancialSettings({
      incomeEntries: [...(this.store.state().data.incomeEntries ?? []), entry],
    });
    return saved.ok ? { ok: true, value: entry } : saved;
  }

  async updateIncomeEntry(
    id: string,
    patch: Pick<IncomeEntry, "title" | "amountCents" | "date">,
  ): Promise<Result<null>> {
    const entries = this.store.state().data.incomeEntries ?? [];
    if (!entries.some((entry) => entry.id === id))
      return { ok: false, error: "No encontramos ese ingreso." };
    const title = patch.title.trim();
    if (
      !title ||
      title.length > 80 ||
      !Number.isSafeInteger(patch.amountCents) ||
      patch.amountCents <= 0 ||
      !isValidIsoDate(patch.date)
    )
      return { ok: false, error: "Revisa el título, el importe y la fecha del ingreso." };
    return this.store.saveFinancialSettings({
      incomeEntries: entries.map((entry) =>
        entry.id === id ? { ...entry, ...patch, title, updatedAt: Date.now() } : entry,
      ),
    });
  }

  deleteIncomeEntry(id: string): Promise<Result<null>> {
    const { data } = this.store.state();
    const entry = (data.incomeEntries ?? []).find((item) => item.id === id);
    const migratedIncomeMonths = entry?.legacySourceMonth
      ? (data.migratedIncomeMonths ?? []).filter(
          (month) => month !== entry.legacySourceMonth,
        )
      : data.migratedIncomeMonths;
    return this.store.saveFinancialSettings({
      incomeEntries: (data.incomeEntries ?? []).filter((item) => item.id !== id),
      ...(migratedIncomeMonths === undefined ? {} : { migratedIncomeMonths }),
    });
  }

  /** Copia el sueldo legado como ingreso titulado una sola vez y conserva income.byMonth. */
  async migrateLegacyIncome(month: MonthKey): Promise<Result<null>> {
    const writable = this.store.requireWritable();
    if (!writable.ok) return writable;
    if (!isValidMonthKey(month)) return { ok: false, error: "El mes no es válido." };
    const { data } = this.store.state();
    const migration = createLegacyIncomeMigration(data, month, Date.now());
    if (migration === null) {
      return data.income.byMonth[month] === undefined
        ? { ok: false, error: "Este mes no tiene un sueldo antiguo para migrar." }
        : { ok: true, value: null };
    }
    return this.store.saveFinancialSettings(migration);
  }
}
