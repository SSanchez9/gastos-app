import { getState, saveFinancialSettings } from "../../core/store";
import type { MonthKey, Result } from "../../core/types";
import {
  checkSavingsAdjustment,
  checkSavingsBase,
  type SavingsAdjustmentInput,
} from "./savings";

/** Guarda lo que tenías ahorrado al empezar `baseMonth`. Conserva los ajustes. */
export function setSavingsBase(
  baseCents: number,
  baseMonth: MonthKey,
): Promise<Result<null>> {
  const checked = checkSavingsBase(baseCents, baseMonth);
  if (!checked.ok) return Promise.resolve(checked);
  return saveFinancialSettings({
    savings: { adjustments: [], ...getState().data.savings, baseCents, baseMonth },
  });
}

/** Añade dinero que entra o sale del ahorro sin pasar por ingresos ni gastos. */
export function addSavingsAdjustment(
  input: SavingsAdjustmentInput,
): Promise<Result<null>> {
  const savings = getState().data.savings;
  if (savings === undefined)
    return Promise.resolve({ ok: false, error: "Primero indica tu ahorro base." });
  const checked = checkSavingsAdjustment(input);
  if (!checked.ok) return Promise.resolve(checked);
  const now = Date.now();
  return saveFinancialSettings({
    savings: {
      ...savings,
      adjustments: [
        ...savings.adjustments,
        { id: crypto.randomUUID(), ...checked.value, createdAt: now, updatedAt: now },
      ],
    },
  });
}

export function updateSavingsAdjustment(
  id: string,
  input: SavingsAdjustmentInput,
): Promise<Result<null>> {
  const savings = getState().data.savings;
  if (!savings?.adjustments.some((adjustment) => adjustment.id === id))
    return Promise.resolve({ ok: false, error: "Ese ajuste ya no existe." });
  const checked = checkSavingsAdjustment(input);
  if (!checked.ok) return Promise.resolve(checked);
  return saveFinancialSettings({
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

export function deleteSavingsAdjustment(id: string): Promise<Result<null>> {
  const savings = getState().data.savings;
  if (savings === undefined) return Promise.resolve({ ok: true, value: null });
  return saveFinancialSettings({
    savings: {
      ...savings,
      adjustments: savings.adjustments.filter((adjustment) => adjustment.id !== id),
    },
  });
}
