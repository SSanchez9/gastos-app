import {
  FALLBACK_CATEGORY,
  createCategory,
  getCategories,
  planCategoryDeletion,
  renameCategory as renameInList,
} from "../../core/categories";
import {
  getState,
  requireWritable,
  saveFinancialSettings,
  setCategoryFilter,
} from "../../core/state";
import type { CategoryKey, Result } from "../../core/types";
import * as repository from "../../firebase/repository";

/** Añade una categoría con icono y color automáticos. */
export function addCategory(name: string): Promise<Result<null>> {
  const created = createCategory(
    name,
    getCategories(getState().data),
    `cat-${crypto.randomUUID()}`,
    Date.now(),
  );
  if (!created.ok) return Promise.resolve(created);
  return saveFinancialSettings({
    categories: [...getCategories(getState().data), created.value],
  });
}

/** Cambia el nombre de una categoría; sus movimientos no se modifican. */
export function renameCategory(id: CategoryKey, name: string): Promise<Result<null>> {
  const renamed = renameInList(getCategories(getState().data), id, name);
  if (!renamed.ok) return Promise.resolve(renamed);
  return saveFinancialSettings({ categories: renamed.value });
}

/**
 * Borra una categoría. Sus movimientos y gastos fijos pasan a «Otros»: primero se
 * mueven los movimientos y después se guarda la lista. Si algo falla a medias,
 * repetir el borrado termina el trabajo sin duplicar nada.
 */
export async function deleteCategory(
  id: CategoryKey,
): Promise<Result<{ movedExpenses: number; movedRecurring: number }>> {
  const writable = requireWritable();
  if (!writable.ok) return writable;
  const plan = planCategoryDeletion(getState().data, id);
  if (!plan.ok) return plan;
  const { categories, expenseIds, recurring, movedRecurring } = plan.value;
  if (expenseIds.length > 0) {
    const moved = await repository.moveExpensesToCategory(
      writable.value,
      expenseIds,
      FALLBACK_CATEGORY,
    );
    if (!moved.ok) return moved;
  }
  const saved = await saveFinancialSettings({ categories, recurring });
  if (!saved.ok) return saved;
  if (getState().ui.categoryFilter === id) setCategoryFilter("all");
  return { ok: true, value: { movedExpenses: expenseIds.length, movedRecurring } };
}
