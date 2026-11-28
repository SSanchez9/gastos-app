import { getState, requireWritable, saveFinancialSettings } from "../../core/state";
import type { IncomeEntry, MonthKey, Result } from "../../core/types";
import { validateAmount } from "../../core/validate";
import * as repository from "../../firebase/repository";
import { createLegacyIncomeMigration } from "../../shared/calc";
import { isValidIsoDate, isValidMonthKey } from "../../shared/format";

export async function setIncome(month: MonthKey, cents: number): Promise<Result<number>> {
  const writable = requireWritable();
  if (!writable.ok) return writable;

  if (!isValidMonthKey(month)) return { ok: false, error: "El mes no es válido." };
  const checked = validateAmount(cents);
  if (!checked.ok) return checked;

  const saved = await repository.saveMonthlyIncome(writable.value, month, cents);
  if (!saved.ok) return saved;
  if ((getState().data.migratedIncomeMonths ?? []).includes(month)) {
    const entryId = `legacy-income:${month}`;
    const incomeEntries = (getState().data.incomeEntries ?? []).map((entry) =>
      entry.id === entryId
        ? { ...entry, amountCents: cents, updatedAt: Date.now() }
        : entry,
    );
    const settingsSaved = await saveFinancialSettings({ incomeEntries });
    if (!settingsSaved.ok) return settingsSaved;
  }
  return checked;
}

export async function clearIncome(month: MonthKey): Promise<Result<null>> {
  const writable = requireWritable();
  if (!writable.ok) return writable;
  const deleted = await repository.deleteMonthlyIncome(writable.value, month);
  if (!deleted.ok) return deleted;
  if ((getState().data.migratedIncomeMonths ?? []).includes(month)) {
    return saveFinancialSettings({
      incomeEntries: (getState().data.incomeEntries ?? []).filter(
        (entry) => entry.id !== `legacy-income:${month}`,
      ),
      migratedIncomeMonths: (getState().data.migratedIncomeMonths ?? []).filter(
        (item) => item !== month,
      ),
    });
  }
  return deleted;
}

export async function addIncomeEntry(
  input: Omit<IncomeEntry, "id" | "createdAt" | "updatedAt">,
): Promise<Result<IncomeEntry>> {
  const writable = requireWritable();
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
  const saved = await saveFinancialSettings({
    incomeEntries: [...(getState().data.incomeEntries ?? []), entry],
  });
  return saved.ok ? { ok: true, value: entry } : saved;
}

export async function updateIncomeEntry(
  id: string,
  patch: Pick<IncomeEntry, "title" | "amountCents" | "date">,
): Promise<Result<null>> {
  if (!(getState().data.incomeEntries ?? []).some((entry) => entry.id === id))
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
  return saveFinancialSettings({
    incomeEntries: (getState().data.incomeEntries ?? []).map((entry) =>
      entry.id === id ? { ...entry, ...patch, title, updatedAt: Date.now() } : entry,
    ),
  });
}

export function deleteIncomeEntry(id: string): Promise<Result<null>> {
  const entry = (getState().data.incomeEntries ?? []).find((item) => item.id === id);
  const migratedIncomeMonths = entry?.legacySourceMonth
    ? (getState().data.migratedIncomeMonths ?? []).filter(
        (month) => month !== entry.legacySourceMonth,
      )
    : getState().data.migratedIncomeMonths;
  return saveFinancialSettings({
    incomeEntries: (getState().data.incomeEntries ?? []).filter((item) => item.id !== id),
    ...(migratedIncomeMonths === undefined ? {} : { migratedIncomeMonths }),
  });
}

/** Copia el sueldo legado como ingreso titulado una sola vez y conserva income.byMonth. */
export async function migrateLegacyIncome(month: MonthKey): Promise<Result<null>> {
  const writable = requireWritable();
  if (!writable.ok) return writable;
  if (!isValidMonthKey(month)) return { ok: false, error: "El mes no es válido." };
  const migration = createLegacyIncomeMigration(getState().data, month, Date.now());
  if (migration === null) {
    return getState().data.income.byMonth[month] === undefined
      ? { ok: false, error: "Este mes no tiene un sueldo antiguo para migrar." }
      : { ok: true, value: null };
  }
  return saveFinancialSettings(migration);
}
