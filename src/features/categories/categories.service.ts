import { Injectable, inject } from "@angular/core";
import {
  FALLBACK_CATEGORY,
  createCategory,
  getCategories,
  planCategoryDeletion,
  renameCategory as renameInList,
} from "../../core/categories";
import { StoreService } from "../../core/store.service";
import type { CategoryKey, Result } from "../../core/types";
import { RepositoryService } from "../../firebase/repository.service";

/** Escrituras de Categorías: añadir, renombrar y borrar. */
@Injectable({ providedIn: "root" })
export class CategoriesService {
  private readonly store = inject(StoreService);
  private readonly repository = inject(RepositoryService);

  /** Añade una categoría con icono y color automáticos. */
  addCategory(name: string): Promise<Result<null>> {
    const categories = getCategories(this.store.state().data);
    const created = createCategory(
      name,
      categories,
      `cat-${crypto.randomUUID()}`,
      Date.now(),
    );
    if (!created.ok) return Promise.resolve(created);
    return this.store.saveFinancialSettings({
      categories: [...categories, created.value],
    });
  }

  /** Cambia el nombre de una categoría; sus movimientos no se modifican. */
  renameCategory(id: CategoryKey, name: string): Promise<Result<null>> {
    const renamed = renameInList(getCategories(this.store.state().data), id, name);
    if (!renamed.ok) return Promise.resolve(renamed);
    return this.store.saveFinancialSettings({ categories: renamed.value });
  }

  /**
   * Borra una categoría. Sus movimientos y gastos fijos pasan a «Otros»: primero se
   * mueven los movimientos y después se guarda la lista. Si algo falla a medias,
   * repetir el borrado termina el trabajo sin duplicar nada.
   */
  async deleteCategory(
    id: CategoryKey,
  ): Promise<Result<{ movedExpenses: number; movedRecurring: number }>> {
    const writable = this.store.requireWritable();
    if (!writable.ok) return writable;
    const plan = planCategoryDeletion(this.store.state().data, id);
    if (!plan.ok) return plan;
    const { categories, expenseIds, recurring, movedRecurring } = plan.value;
    if (expenseIds.length > 0) {
      const moved = await this.repository.moveExpensesToCategory(
        writable.value,
        expenseIds,
        FALLBACK_CATEGORY,
      );
      if (!moved.ok) return moved;
    }
    const saved = await this.store.saveFinancialSettings({ categories, recurring });
    if (!saved.ok) return saved;
    if (this.store.categoryFilter() === id) this.store.setCategoryFilter("all");
    return { ok: true, value: { movedExpenses: expenseIds.length, movedRecurring } };
  }
}
