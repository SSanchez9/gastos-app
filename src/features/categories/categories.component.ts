import {
  ChangeDetectionStrategy,
  Component,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
} from "@angular/core";
import { FormControl, ReactiveFormsModule } from "@angular/forms";
import { RouterLink } from "@angular/router";
import { StoreService } from "../../core/store.service";
import type { CategoryKey, UserCategory } from "../../core/types";
import { CategoryBlobComponent } from "../../shared/blob.component";
import { IconComponent } from "../../shared/icon.component";
import { ToastService } from "../../shared/toast.service";
import { CategoriesService } from "./categories.service";

/** «2 movimientos y 1 gasto fijo», o "" si no se usa. */
function describeUses(expenses: number, recurring: number): string {
  return [
    expenses > 0 ? `${expenses} ${expenses === 1 ? "movimiento" : "movimientos"}` : "",
    recurring > 0
      ? `${recurring} ${recurring === 1 ? "gasto fijo" : "gastos fijos"}`
      : "",
  ]
    .filter(Boolean)
    .join(" y ");
}

/** Pantalla Categorías: añadir, cambiar el nombre y borrar. */
@Component({
  selector: "section[appCategories]",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, IconComponent, CategoryBlobComponent],
  host: { class: "app-screen", "aria-labelledby": "categories-title" },
  templateUrl: "./categories.component.html",
})
export class CategoriesComponent {
  private readonly store = inject(StoreService);
  private readonly categoriesService = inject(CategoriesService);
  private readonly toasts = inject(ToastService);
  private readonly injector = inject(Injector);

  protected readonly rows = computed(() => {
    const data = this.store.data();
    const categories = this.store.categories();
    return categories.map((category) => {
      const expenses = data.expenses.filter(
        (item) => item.category === category.id,
      ).length;
      const recurring = (data.recurring ?? []).filter(
        (item) => item.category === category.id,
      ).length;
      return {
        category,
        expenses,
        recurring,
        meta: describeUses(expenses, recurring) || "Sin movimientos",
        canDelete: categories.length > 1,
      };
    });
  });

  // ---------- Añadir ----------

  protected readonly name = new FormControl("", { nonNullable: true });
  protected readonly addError = signal("");

  protected async add(input: HTMLInputElement): Promise<void> {
    this.addError.set("");
    const name = this.name.value;
    const result = await this.categoriesService.addCategory(name);
    if (!result.ok) {
      this.addError.set(result.error);
      return;
    }
    this.toasts.show(`Categoría «${name.trim()}» añadida.`);
    this.name.reset();
    input.focus();
  }

  // ---------- Cambiar el nombre ----------

  protected readonly editingId = signal<CategoryKey | null>(null);
  protected readonly editError = signal("");
  protected readonly renaming = signal(false);
  protected readonly editName = new FormControl("", { nonNullable: true });

  protected startEdit(category: UserCategory): void {
    this.editName.setValue(category.name);
    this.editError.set("");
    this.editingId.set(category.id);
    this.afterRender(() =>
      document
        .querySelector<HTMLInputElement>(`#category-edit-${CSS.escape(category.id)}`)
        ?.select(),
    );
  }

  protected cancelEdit(category: UserCategory): void {
    this.editingId.set(null);
    this.afterRender(() =>
      document
        .querySelector<HTMLElement>(`#category-edit-button-${CSS.escape(category.id)}`)
        ?.focus(),
    );
  }

  protected async saveName(category: UserCategory): Promise<void> {
    this.renaming.set(true);
    const result = await this.categoriesService.renameCategory(
      category.id,
      this.editName.value,
    );
    this.renaming.set(false);
    if (result.ok) {
      this.editingId.set(null);
      this.toasts.show("Nombre de la categoría cambiado.");
    } else {
      this.editError.set(result.error);
    }
  }

  // ---------- Borrar ----------

  protected readonly deleting = signal<CategoryKey | null>(null);

  protected async remove(row: {
    category: UserCategory;
    expenses: number;
    recurring: number;
  }): Promise<void> {
    const moving = describeUses(row.expenses, row.recurring);
    // Se avisa antes de mover nada a «Otros».
    const question = moving
      ? `¿Borrar la categoría «${row.category.name}»? Sus ${moving} pasarán a la categoría «Otros».`
      : `¿Borrar la categoría «${row.category.name}»?`;
    if (!window.confirm(question)) return;
    this.deleting.set(row.category.id);
    const result = await this.categoriesService.deleteCategory(row.category.id);
    this.deleting.set(null);
    if (!result.ok) {
      window.alert(result.error);
      return;
    }
    const moved = result.value.movedExpenses + result.value.movedRecurring;
    this.toasts.show(
      moved > 0
        ? `Categoría borrada. ${moved} ${moved === 1 ? "elemento pasa" : "elementos pasan"} a «Otros».`
        : "Categoría borrada.",
    );
  }

  private afterRender(callback: () => void): void {
    afterNextRender(callback, { injector: this.injector });
  }
}
