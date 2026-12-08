import { Injectable, inject } from "@angular/core";
import { MISSING_CATEGORY_ERROR, isAvailableCategory } from "../../core/categories";
import { isCategoryKey } from "../../core/config";
import { StoreService } from "../../core/store.service";
import type { Expense, RecurringExpense, Result } from "../../core/types";
import { RepositoryService } from "../../firebase/repository.service";
import { getMonthKey, getTodayIso } from "../../shared/format";

/** Escrituras de Gastos fijos, incluido el registro automático de los que ya tocan. */
@Injectable({ providedIn: "root" })
export class RecurringService {
  private readonly store = inject(StoreService);
  private readonly repository = inject(RepositoryService);

  addRecurringExpense(
    input: Omit<RecurringExpense, "id" | "active" | "lastRunMonth">,
  ): Promise<Result<null>> {
    const { data } = this.store.state();
    if (!isAvailableCategory(data, input.category))
      return Promise.resolve({ ok: false, error: MISSING_CATEGORY_ERROR });
    const recurring: RecurringExpense = {
      ...input,
      id: crypto.randomUUID(),
      active: true,
      lastRunMonth: null,
    };
    return this.store.saveFinancialSettings({
      recurring: [...(data.recurring ?? []), recurring],
    });
  }

  updateRecurringExpense(
    id: string,
    patch: Partial<
      Pick<
        RecurringExpense,
        "active" | "name" | "amountCents" | "category" | "dayOfMonth"
      >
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
    const { data } = this.store.state();
    const current = (data.recurring ?? []).find((item) => item.id === id);
    if (
      patch.category !== undefined &&
      patch.category !== current?.category &&
      !isAvailableCategory(data, patch.category)
    )
      return Promise.resolve({ ok: false, error: MISSING_CATEGORY_ERROR });
    if (
      patch.dayOfMonth !== undefined &&
      (!Number.isInteger(patch.dayOfMonth) ||
        patch.dayOfMonth < 1 ||
        patch.dayOfMonth > 28)
    )
      return Promise.resolve({ ok: false, error: "El día debe estar entre 1 y 28." });
    const recurring = (data.recurring ?? []).map((item) =>
      item.id === id
        ? {
            ...item,
            ...patch,
            ...(patch.name === undefined ? {} : { name: patch.name.trim() }),
          }
        : item,
    );
    return this.store.saveFinancialSettings({ recurring });
  }

  deleteRecurringExpense(id: string): Promise<Result<null>> {
    return this.store.saveFinancialSettings({
      recurring: (this.store.state().data.recurring ?? []).filter(
        (item) => item.id !== id,
      ),
    });
  }

  async registerRecurringExpense(id: string): Promise<Result<null>> {
    const writable = this.store.requireWritable();
    if (!writable.ok) return writable;
    const state = this.store.state();
    const template = (state.data.recurring ?? []).find((item) => item.id === id);
    if (template === undefined || !template.active)
      return { ok: false, error: "Este gasto fijo no está activo." };
    const month = state.ui.selectedMonth;
    const deterministicId = `recurring-${template.id}-${month}`;
    const markRegistered = (): Promise<Result<null>> =>
      this.store.saveFinancialSettings({
        recurring: (this.store.state().data.recurring ?? []).map((item) =>
          item.id === id ? { ...item, lastRunMonth: month } : item,
        ),
      });
    const alreadyExists = state.data.expenses.some(
      (item) =>
        item.id === deterministicId ||
        (item.recurringId === template.id && item.recurringMonth === month),
    );
    if (alreadyExists) return markRegistered();
    if (template.lastRunMonth === month)
      return { ok: false, error: "Este gasto ya está registrado este mes." };
    const existing = state.data.expenses.find(
      (item) =>
        item.date.startsWith(`${month}-`) && item.note === `Pago fijo: ${template.name}`,
    );
    if (existing === undefined) {
      const date = `${month}-${String(template.dayOfMonth).padStart(2, "0")}`;
      const now = Date.now();
      const firstWallet = state.data.wallets?.[0];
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
      const created = await this.repository.createExpense(writable.value, expense);
      if (!created.ok) return created;
    }
    return markRegistered();
  }

  registerDueRecurringExpenses(today = getTodayIso()): void {
    const month = getMonthKey(today);
    const state = this.store.state();
    // Solo con sesión, datos cargados y conexión (lo mismo que exige cualquier escritura).
    if (month !== state.ui.selectedMonth || !this.store.requireWritable().ok) return;
    const day = Number(today.slice(8, 10));
    for (const item of state.data.recurring ?? []) {
      if (item.active && item.dayOfMonth <= day && item.lastRunMonth !== month) {
        void this.registerRecurringExpense(item.id).then((result) => {
          if (!result.ok)
            console.warn(
              `No se pudo registrar el gasto fijo ${item.name}: ${result.error}`,
            );
        });
      }
    }
  }
}
