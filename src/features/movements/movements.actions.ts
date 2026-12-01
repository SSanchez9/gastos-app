import { MISSING_CATEGORY_ERROR, isAvailableCategory } from "../../core/categories";
import { getState, requireWritable } from "../../core/store";
import type { Expense, NewExpense, Result } from "../../core/types";
import { validateExpenseInput } from "../../core/validate";
import * as repository from "../../firebase/repository";

export async function addExpense(input: NewExpense): Promise<Result<Expense>> {
  const writable = requireWritable();
  if (!writable.ok) return writable;

  const checked = validateExpenseInput(input);
  if (!checked.ok) return checked;
  if (!isAvailableCategory(getState().data, checked.value.category))
    return { ok: false, error: MISSING_CATEGORY_ERROR };
  if (
    input.walletId &&
    !(getState().data.wallets ?? []).some((wallet) => wallet.id === input.walletId)
  )
    return { ok: false, error: "La cartera seleccionada ya no existe." };

  const now = Date.now();
  const expense: Expense = {
    ...checked.value,
    id: crypto.randomUUID(),
    createdAt: now,
    updatedAt: now,
  };

  const saved = await repository.createExpense(writable.value, expense);
  return saved.ok ? { ok: true, value: expense } : saved;
}

export async function updateExpense(
  id: string,
  input: NewExpense,
): Promise<Result<Expense>> {
  const writable = requireWritable();
  if (!writable.ok) return writable;

  const existing = getState().data.expenses.find((expense) => expense.id === id);
  if (existing === undefined) return { ok: false, error: "El gasto no existe." };

  const checked = validateExpenseInput(input);
  if (!checked.ok) return checked;
  // Se puede conservar la categoría que ya tenía; cambiarla exige una de la lista.
  if (
    checked.value.category !== existing.category &&
    !isAvailableCategory(getState().data, checked.value.category)
  )
    return { ok: false, error: MISSING_CATEGORY_ERROR };
  if (
    input.walletId &&
    !(getState().data.wallets ?? []).some((wallet) => wallet.id === input.walletId)
  )
    return { ok: false, error: "La cartera seleccionada ya no existe." };

  const updated: Expense = { ...existing, ...checked.value, updatedAt: Date.now() };
  const saved = await repository.updateExpense(writable.value, updated);
  return saved.ok ? { ok: true, value: updated } : saved;
}

export async function deleteExpense(id: string): Promise<Result<null>> {
  const writable = requireWritable();
  if (!writable.ok) return writable;

  if (!getState().data.expenses.some((expense) => expense.id === id)) {
    return { ok: false, error: "El gasto no existe." };
  }
  return repository.deleteExpense(writable.value, id);
}
