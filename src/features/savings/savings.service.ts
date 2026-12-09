import { Injectable, inject } from "@angular/core";
import { StoreService } from "../../core/store.service";
import type { MonthKey, Result } from "../../core/types";
import {
  checkSavingsAdjustment,
  checkSavingsBase,
  type SavingsAdjustmentInput,
} from "./savings";

/** Escrituras de Ahorro: el ahorro base y los ajustes. */
@Injectable({ providedIn: "root" })
export class SavingsService {
  private readonly store = inject(StoreService);

  /** Guarda lo que tenías ahorrado al empezar `baseMonth`. Conserva los ajustes. */
  setSavingsBase(baseCents: number, baseMonth: MonthKey): Promise<Result<null>> {
    const checked = checkSavingsBase(baseCents, baseMonth);
    if (!checked.ok) return Promise.resolve(checked);
    return this.store.saveFinancialSettings({
      savings: {
        adjustments: [],
        ...this.store.state().data.savings,
        baseCents,
        baseMonth,
      },
    });
  }

  /** Añade dinero que entra o sale del ahorro sin pasar por ingresos ni gastos. */
  addSavingsAdjustment(input: SavingsAdjustmentInput): Promise<Result<null>> {
    const savings = this.store.state().data.savings;
    if (savings === undefined)
      return Promise.resolve({ ok: false, error: "Primero indica tu ahorro base." });
    const checked = checkSavingsAdjustment(input);
    if (!checked.ok) return Promise.resolve(checked);
    const now = Date.now();
    return this.store.saveFinancialSettings({
      savings: {
        ...savings,
        adjustments: [
          ...savings.adjustments,
          { id: crypto.randomUUID(), ...checked.value, createdAt: now, updatedAt: now },
        ],
      },
    });
  }

  updateSavingsAdjustment(
    id: string,
    input: SavingsAdjustmentInput,
  ): Promise<Result<null>> {
    const savings = this.store.state().data.savings;
    if (!savings?.adjustments.some((adjustment) => adjustment.id === id))
      return Promise.resolve({ ok: false, error: "Ese ajuste ya no existe." });
    const checked = checkSavingsAdjustment(input);
    if (!checked.ok) return Promise.resolve(checked);
    return this.store.saveFinancialSettings({
      savings: {
        ...savings,
        adjustments: savings.adjustments.map((adjustment) =>
          adjustment.id === id
            ? { ...adjustment, ...checked.value, updatedAt: Date.now() }
            : adjustment,
        ),
      },
    });
  }

  deleteSavingsAdjustment(id: string): Promise<Result<null>> {
    const savings = this.store.state().data.savings;
    if (savings === undefined) return Promise.resolve({ ok: true, value: null });
    return this.store.saveFinancialSettings({
      savings: {
        ...savings,
        adjustments: savings.adjustments.filter((adjustment) => adjustment.id !== id),
      },
    });
  }
}
