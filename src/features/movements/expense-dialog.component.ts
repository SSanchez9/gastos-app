// Diálogo «Añadir movimiento»: entrada rápida, formulario completo y edición.
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from "@angular/core";
import { FormControl, FormGroup, ReactiveFormsModule } from "@angular/forms";
import { RouterLink } from "@angular/router";
import { guessCategoryFromText } from "../../core/categories";
import { StoreService } from "../../core/store.service";
import type { CategoryKey, Expense, NewExpense, Result } from "../../core/types";
import { CategoryBlobComponent } from "../../shared/blob.component";
import {
  centsToInputString,
  eurosToCents,
  formatMoney,
  getMonthKey,
  getTodayIso,
} from "../../shared/format";
import { IconComponent } from "../../shared/icon.component";
import { ToastService } from "../../shared/toast.service";
import { relativeDayLabel } from "../../shared/ui";
import { ExpenseDialogService } from "./expense-dialog.service";
import type { ExpenseDialogHandle } from "./expense-dialog.service";
import type { ExpenseLink } from "./expense-link";
import { MovementsService } from "./movements.service";
import { parseQuickEntry, quickEntryDraft } from "./quick-entry";

@Component({
  selector: "dialog[appExpenseDialog]",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, IconComponent, CategoryBlobComponent],
  host: {
    class: "dialog expense-dialog",
    id: "expense-dialog",
    "aria-labelledby": "expense-form-title",
    "(click)": "onBackdropClick($event)",
    "(cancel)": "onEscape()",
  },
  templateUrl: "./expense-dialog.component.html",
})
export class ExpenseDialogComponent implements ExpenseDialogHandle {
  private readonly store = inject(StoreService);
  private readonly movementsService = inject(MovementsService);
  private readonly toasts = inject(ToastService);
  private readonly dialog: HTMLDialogElement = inject(ElementRef).nativeElement;
  private readonly injector = inject(Injector);

  private readonly amountInput =
    viewChild.required<ElementRef<HTMLInputElement>>("amount");
  private readonly quickInput = viewChild.required<ElementRef<HTMLInputElement>>("quick");

  protected readonly categories = this.store.categories;
  protected readonly wallets = computed(() => this.store.data().wallets ?? []);

  protected readonly form = new FormGroup({
    amount: new FormControl("", { nonNullable: true }),
    date: new FormControl(getTodayIso(), { nonNullable: true }),
    note: new FormControl("", { nonNullable: true }),
    wallet: new FormControl("", { nonNullable: true }),
  });
  /** Categoría elegida en los botones (no es un campo de texto). */
  protected readonly category = signal<CategoryKey>(this.categories()[0]?.id ?? "otros");

  private readonly editingId = signal<string | null>(null);
  protected readonly editing = computed(() => this.editingId() !== null);
  /** Formulario completo visible (al editar o tras «Añadir gasto completo»). */
  protected readonly completeVisible = signal(false);
  protected readonly error = signal("");
  protected readonly submitting = signal(false);

  protected readonly quickText = signal("");
  /** Lo que la entrada rápida ha entendido, para revisarlo antes de guardar. */
  protected readonly quickPreview = computed(() => {
    const parsed = this.parseQuick(this.quickText());
    const amountCents = parsed === null ? null : eurosToCents(parsed.amount);
    if (parsed === null || amountCents === null) return null;
    const info = this.store.category(parsed.category);
    return {
      amount: formatMoney(amountCents),
      icon: info.icon,
      categoryName: info.name,
      day: relativeDayLabel(parsed.date),
    };
  });

  constructor() {
    const unregister = inject(ExpenseDialogService).register(this);
    inject(DestroyRef).onDestroy(unregister);

    // Si la lista de categorías o carteras cambia y la elegida ya no está, se vuelve
    // a la primera categoría o a «Sin asignar» (salvo al editar, que puede conservar
    // la categoría que ya tenía el movimiento).
    effect(() => {
      const categories = this.categories();
      untracked(() => {
        if (this.editing()) return;
        if (!categories.some((item) => item.id === this.category()))
          this.category.set(categories[0]?.id ?? "otros");
      });
    });
    effect(() => {
      const wallets = this.wallets();
      untracked(() => {
        const wallet = this.form.controls.wallet;
        if (wallet.value && !wallets.some((item) => item.id === wallet.value))
          wallet.setValue("");
      });
    });
  }

  // ---------- Lo que usa el resto de la app (ExpenseDialogService) ----------

  openNew(): void {
    if (this.dialog.open) return;
    this.editingId.set(null);
    this.setEditMode(false);
    this.quickText.set("");
    this.dialog.showModal();
  }

  openEdit(expense: Expense): void {
    this.editingId.set(expense.id);
    this.setEditMode(true);
    this.form.setValue({
      amount: centsToInputString(expense.amountCents),
      date: expense.date,
      note: expense.note,
      wallet: expense.walletId ?? "",
    });
    this.category.set(expense.category);
    this.error.set("");
    // Al abrir, el foco va al botón de cerrar (autofocus del diálogo), como siempre.
    if (!this.dialog.open) this.dialog.showModal();
  }

  openFromLink(link: ExpenseLink): void {
    this.cancelEditing(false);
    this.quickText.set("");
    this.form.patchValue({
      amount: centsToInputString(link.amountCents),
      note: link.note,
      date: link.date ?? getTodayIso(),
    });
    const guessed = guessCategoryFromText(link.note, this.categories());
    if (guessed !== null) this.category.set(guessed);
    if (!this.dialog.open) this.dialog.showModal();
    this.showCompleteForm();
  }

  close(): void {
    if (this.dialog.open) this.cancelEditing();
  }

  onExpenseDeleted(id: string): void {
    if (this.editingId() === id) this.cancelEditing();
  }

  cancelEditingIfAny(): void {
    if (this.editingId() !== null) this.cancelEditing();
  }

  // ---------- Eventos de la plantilla ----------

  protected cancelEditing(closeDialog = true): void {
    this.editingId.set(null);
    this.setEditMode(false);
    this.resetForm({ keepContext: false });
    if (closeDialog && this.dialog.open) this.dialog.close();
  }

  protected onBackdropClick(event: MouseEvent): void {
    if (event.target === this.dialog) this.cancelEditing();
  }

  /** Escape cierra el diálogo; al añadir se conservan fecha y categoría. */
  protected onEscape(): void {
    const wasEditing = this.editingId() !== null;
    this.editingId.set(null);
    this.setEditMode(false);
    this.resetForm({ keepContext: !wasEditing });
  }

  protected selectCategory(category: CategoryKey): void {
    this.category.set(category);
  }

  /** Pasa al formulario completo lo que ya se había escrito en la entrada rápida. */
  protected openCompleteForm(): void {
    const { data } = this.store.state();
    const draft = quickEntryDraft(this.quickText(), this.categories(), data.expenses);
    if (draft !== null) {
      this.form.patchValue({ amount: draft.amount, note: draft.note });
      if (draft.category !== null) this.category.set(draft.category);
      if (draft.date !== null) this.form.controls.date.setValue(draft.date);
    }
    this.showCompleteForm();
  }

  protected onQuickInput(value: string): void {
    this.quickInput().nativeElement.setCustomValidity("");
    this.quickText.set(value);
  }

  /** Entrada rápida: interpreta textos como «12 café» o «45 supermercado ayer». */
  protected addQuickEntry(): void {
    const input = this.quickInput().nativeElement;
    const parsed = this.parseQuick(this.quickText());
    if (parsed === null) {
      input.setCustomValidity("Escribe un importe, por ejemplo: 12 café");
      input.reportValidity();
      return;
    }
    input.setCustomValidity("");
    this.cancelEditing(false);
    this.form.patchValue({
      amount: parsed.amount,
      note: parsed.words,
      date: parsed.date,
    });
    this.category.set(parsed.category);
    void this.submit();
    this.quickText.set("");
  }

  protected async submit(): Promise<void> {
    const input = this.readForm();
    if (!input.ok) {
      this.error.set(input.error);
      return;
    }

    const idBeingEdited = this.editingId();
    this.submitting.set(true);
    const result =
      idBeingEdited === null
        ? await this.movementsService.addExpense(input.value)
        : await this.movementsService.updateExpense(idBeingEdited, input.value);
    this.submitting.set(false);

    if (!result.ok) {
      this.error.set(result.error);
      return;
    }

    // Muestra el mes y la categoría del gasto guardado para que se vea en la lista.
    this.store.setSelectedMonth(getMonthKey(result.value.date));
    const filter = this.store.categoryFilter();
    if (filter !== "all" && filter !== result.value.category)
      this.store.setCategoryFilter("all");

    this.toasts.show(
      idBeingEdited !== null
        ? "Cambios guardados."
        : `Movimiento añadido: ${formatMoney(result.value.amountCents)} en ${this.store.category(result.value.category).name}.`,
    );
    if (idBeingEdited !== null) {
      this.cancelEditing();
    } else {
      this.resetForm({ keepContext: true });
      if (this.dialog.open) this.dialog.close();
    }
  }

  // ---------- Ayudas ----------

  private parseQuick(text: string): ReturnType<typeof parseQuickEntry> {
    const { data } = this.store.state();
    return parseQuickEntry(text.trim(), this.categories(), data.expenses);
  }

  /** Lee el formulario. La validación completa la repiten las acciones. */
  private readForm(): Result<NewExpense> {
    const { amount, date, note, wallet } = this.form.getRawValue();
    const amountCents = eurosToCents(amount);
    if (amountCents === null) {
      return { ok: false, error: "Introduce un importe válido, por ejemplo 12,50." };
    }
    return {
      ok: true,
      value: {
        amountCents,
        category: this.category(),
        date,
        note,
        ...(wallet ? { walletId: wallet } : {}),
      },
    };
  }

  private setEditMode(editing: boolean): void {
    this.completeVisible.set(editing);
  }

  private showCompleteForm(): void {
    this.completeVisible.set(true);
    this.focusAmount();
  }

  /**
   * Vacía el formulario. Con keepContext se conservan fecha y categoría, útil para
   * anotar varios gastos seguidos.
   */
  private resetForm(options: { keepContext: boolean }): void {
    this.form.patchValue({ amount: "", note: "" });
    if (!options.keepContext) {
      this.form.controls.date.setValue(getTodayIso());
      this.category.set(this.categories()[0]?.id ?? "otros");
    }
    this.error.set("");
    this.focusAmount();
  }

  /** El campo puede estar oculto hasta el siguiente pintado: se enfoca después. */
  private focusAmount(): void {
    afterNextRender(() => this.amountInput().nativeElement.focus(), {
      injector: this.injector,
    });
  }
}
