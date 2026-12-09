import { Injectable, inject } from "@angular/core";
import { MISSING_CATEGORY_ERROR, isAvailableCategory } from "../../core/categories";
import { StoreService } from "../../core/store.service";
import type { Expense, NewExpense, Result } from "../../core/types";
import { validateExpenseInput } from "../../core/validate";
import { RepositoryService } from "../../firebase/repository.service";

/** Escrituras de Movimientos: añadir, editar, borrar y deshacer un borrado. */
@Injectable({ providedIn: "root" })
export class MovementsService {
  private readonly store = inject(StoreService);
  private readonly repository = inject(RepositoryService);

  async addExpense(input: NewExpense): Promise<Result<Expense>> {
    const writable = this.store.requireWritable();
    if (!writable.ok) return writable;

    const checked = validateExpenseInput(input);
    if (!checked.ok) return checked;
    const { data } = this.store.state();
    if (!isAvailableCategory(data, checked.value.category))
      return { ok: false, error: MISSING_CATEGORY_ERROR };
    if (
      input.walletId &&
      !(data.wallets ?? []).some((wallet) => wallet.id === input.walletId)
    )
      return { ok: false, error: "La cartera seleccionada ya no existe." };

    const now = Date.now();
    const expense: Expense = {
      ...checked.value,
      id: crypto.randomUUID(),
      createdAt: now,
      updatedAt: now,
    };

    const saved = await this.repository.createExpense(writable.value, expense);
    return saved.ok ? { ok: true, value: expense } : saved;
  }

  async updateExpense(id: string, input: NewExpense): Promise<Result<Expense>> {
    const writable = this.store.requireWritable();
    if (!writable.ok) return writable;

    const { data } = this.store.state();
    const existing = data.expenses.find((expense) => expense.id === id);
    if (existing === undefined) return { ok: false, error: "El gasto no existe." };

    const checked = validateExpenseInput(input);
    if (!checked.ok) return checked;
    // Se puede conservar la categoría que ya tenía; cambiarla exige una de la lista.
    if (
      checked.value.category !== existing.category &&
      !isAvailableCategory(data, checked.value.category)
    )
      return { ok: false, error: MISSING_CATEGORY_ERROR };
    if (
      input.walletId &&
      !(data.wallets ?? []).some((wallet) => wallet.id === input.walletId)
    )
      return { ok: false, error: "La cartera seleccionada ya no existe." };

    const updated: Expense = { ...existing, ...checked.value, updatedAt: Date.now() };
    const saved = await this.repository.updateExpense(writable.value, updated);
    return saved.ok ? { ok: true, value: updated } : saved;
  }

  /**
   * Deshace un borrado: vuelve a guardar el movimiento tal como estaba (mismo id, fecha
   * de creación, cartera y gasto fijo), así que repetirlo no duplica nada.
   */
  async restoreExpense(expense: Expense): Promise<Result<null>> {
    const writable = this.store.requireWritable();
    if (!writable.ok) return writable;
    if (this.store.state().data.expenses.some((item) => item.id === expense.id)) {
      return { ok: true, value: null };
    }
    return this.repository.createExpense(writable.value, expense);
  }

  async deleteExpense(id: string): Promise<Result<null>> {
    const writable = this.store.requireWritable();
    if (!writable.ok) return writable;

    if (!this.store.state().data.expenses.some((expense) => expense.id === id)) {
      return { ok: false, error: "El gasto no existe." };
    }
    return this.repository.deleteExpense(writable.value, id);
  }
}
