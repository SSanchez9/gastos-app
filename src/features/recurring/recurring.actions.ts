import { MISSING_CATEGORY_ERROR, isAvailableCategory } from "../../core/categories";
import { isCategoryKey } from "../../core/config";
import { getState, requireWritable, saveFinancialSettings } from "../../core/store";
import type { Expense, RecurringExpense, Result } from "../../core/types";
import * as repository from "../../firebase/repository";
import { getMonthKey, getTodayIso } from "../../shared/format";

export function addRecurringExpense(
  input: Omit<RecurringExpense, "id" | "active" | "lastRunMonth">,
): Promise<Result<null>> {
  if (!isAvailableCategory(getState().data, input.category))
    return Promise.resolve({ ok: false, error: MISSING_CATEGORY_ERROR });
  const recurring: RecurringExpense = {
    ...input,
    id: crypto.randomUUID(),
    active: true,
    lastRunMonth: null,
  };
  return saveFinancialSettings({
    recurring: [...(getState().data.recurring ?? []), recurring],
  });
}

export function updateRecurringExpense(
  id: string,
  patch: Partial<
    Pick<RecurringExpense, "active" | "name" | "amountCents" | "category" | "dayOfMonth">
  >,
): Promise<Result<null>> {
  if (patch.name !== undefined && (!patch.name.trim() || patch.name.trim().length > 60))
    return Promise.resolve({ ok: false, error: "El título no es válido." });
  if (
    patch.amountCents !== undefined &&
    (!Number.isSafeInteger(patch.amountCents) || patch.amountCents <= 0)
  )
    return Promise.resolve({ ok: false, error: "El importe no es válido." });
  if (patch.category !== undefined && !isCategoryKey(patch.category))
    return Promise.resolve({ ok: false, error: "La categoría no es válida." });
  const current = (getState().data.recurring ?? []).find((item) => item.id === id);
  if (
    patch.category !== undefined &&
    patch.category !== current?.category &&
    !isAvailableCategory(getState().data, patch.category)
  )
    return Promise.resolve({ ok: false, error: MISSING_CATEGORY_ERROR });
  if (
    patch.dayOfMonth !== undefined &&
    (!Number.isInteger(patch.dayOfMonth) || patch.dayOfMonth < 1 || patch.dayOfMonth > 28)
  )
    return Promise.resolve({ ok: false, error: "El día debe estar entre 1 y 28." });
  const recurring = (getState().data.recurring ?? []).map((item) =>
    item.id === id
      ? {
          ...item,
          ...patch,
          ...(patch.name === undefined ? {} : { name: patch.name.trim() }),
        }
      : item,
  );
  return saveFinancialSettings({ recurring });
}

export function deleteRecurringExpense(id: string): Promise<Result<null>> {
  return saveFinancialSettings({
    recurring: (getState().data.recurring ?? []).filter((item) => item.id !== id),
  });
}

export async function registerRecurringExpense(id: string): Promise<Result<null>> {
  const writable = requireWritable();
  if (!writable.ok) return writable;
  const template = (getState().data.recurring ?? []).find((item) => item.id === id);
  if (template === undefined || !template.active)
    return { ok: false, error: "Este gasto fijo no está activo." };
  const month = getState().ui.selectedMonth;
  const deterministicId = `recurring-${template.id}-${month}`;
  const alreadyExists = getState().data.expenses.some(
    (item) =>
      item.id === deterministicId ||
      (item.recurringId === template.id && item.recurringMonth === month),
  );
  if (alreadyExists) {
    const recurring = (getState().data.recurring ?? []).map((item) =>
      item.id === id ? { ...item, lastRunMonth: month } : item,
    );
    return saveFinancialSettings({ recurring });
  }
  if (template.lastRunMonth === month)
    return { ok: false, error: "Este gasto ya está registrado este mes." };
  const existing = getState().data.expenses.find(
    (item) =>
      item.date.startsWith(`${month}-`) && item.note === `Pago fijo: ${template.name}`,
  );
  if (existing === undefined) {
    const date = `${month}-${String(template.dayOfMonth).padStart(2, "0")}`;
    const now = Date.now();
    const firstWallet = getState().data.wallets?.[0];
    const expense: Expense = {
      amountCents: template.amountCents,
      category: template.category,
      date,
      note: `Pago fijo: ${template.name}`,
      ...(firstWallet ? { walletId: firstWallet.id } : {}),
      id: deterministicId,
      recurringId: template.id,
      recurringMonth: month,
      createdAt: now,
      updatedAt: now,
    };
    const created = await repository.createExpense(writable.value, expense);
    if (!created.ok) return created;
  }
  const recurring = (getState().data.recurring ?? []).map((item) =>
    item.id === id ? { ...item, lastRunMonth: month } : item,
  );
  return saveFinancialSettings({ recurring });
}

export function registerDueRecurringExpenses(today = getTodayIso()): void {
  const month = getMonthKey(today);
  // Solo con sesión, datos cargados y conexión (lo mismo que exige cualquier escritura).
  if (month !== getState().ui.selectedMonth || !requireWritable().ok) return;
  const day = Number(today.slice(8, 10));
  for (const item of getState().data.recurring ?? []) {
    if (item.active && item.dayOfMonth <= day && item.lastRunMonth !== month) {
      void registerRecurringExpense(item.id).then((result) => {
        if (!result.ok)
          console.warn(
            `No se pudo registrar el gasto fijo ${item.name}: ${result.error}`,
          );
      });
    }
  }
}
