// Diálogo «Añadir movimiento»: gasto o ingreso, entrada rápida y edición de gastos.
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
import { toSignal } from "@angular/core/rxjs-interop";
import { FormControl, FormGroup, ReactiveFormsModule } from "@angular/forms";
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
  isValidMonthKey,
} from "../../shared/format";
import { IconComponent } from "../../shared/icon.component";
import { ToastService } from "../../shared/toast.service";
import { monthName, relativeDayLabel } from "../../shared/ui";
import { IncomeService } from "../income/income.service";
import { ExpenseDialogService } from "./expense-dialog.service";
import type { ExpenseDialogHandle } from "./expense-dialog.service";
import type { ExpenseLink } from "./expense-link";
import { MovementsService } from "./movements.service";
import { parseQuickIncome, quickEntryDraft } from "./quick-entry";
import type { QuickEntryDraft } from "./quick-entry";

type EntryKind = "expense" | "income";

@Component({
  selector: "dialog[appExpenseDialog]",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, IconComponent, CategoryBlobComponent],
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
  private readonly incomeService = inject(IncomeService);
  private readonly toasts = inject(ToastService);
  private readonly dialog: HTMLDialogElement = inject(ElementRef).nativeElement;
  private readonly injector = inject(Injector);

  private readonly amountInput =
    viewChild.required<ElementRef<HTMLInputElement>>("amount");

  private readonly quickInput = viewChild.required<ElementRef<HTMLInputElement>>("quick");

  protected readonly categories = this.store.categories;

  protected readonly form = new FormGroup({
    amount: new FormControl("", { nonNullable: true }),
    date: new FormControl(getTodayIso(), { nonNullable: true }),
    note: new FormControl("", { nonNullable: true }),
  });
  protected readonly kinds = [
    { id: "expense", label: "Gasto", icon: "arrow-out" },
    { id: "income", label: "Ingreso", icon: "arrow-in" },
  ] as const;
  /** Lo que se va a añadir. Al editar siempre es un gasto. */
  protected readonly kind = signal<EntryKind>("expense");
  protected readonly dateText = toSignal(this.form.controls.date.valueChanges, {
    initialValue: this.form.controls.date.value,
  });
  protected readonly amountText = toSignal(this.form.controls.amount.valueChanges, {
    initialValue: "",
  });
  /** Categoría elegida en los botones (no es un campo de texto). */
  protected readonly category = signal<CategoryKey>(this.categories()[0]?.id ?? "otros");

  private readonly editingId = signal<string | null>(null);
  protected readonly editing = computed(() => this.editingId() !== null);
  protected readonly error = signal("");
  protected readonly submitting = signal(false);

  protected readonly quickText = signal("");
  /** Formulario completo o, si es false, la entrada rápida (con la que se abre). */
  protected readonly completeVisible = signal(false);
  /** Lo que la entrada rápida ha entendido, para revisarlo antes de guardar. */
  protected readonly quickPreview = computed(() => {
    const income = parseQuickIncome(this.quickText());
    if (income !== null) {
      return {
        amount: formatMoney(eurosToCents(income.amount) ?? 0),
        icon: "arrow-in" as const,
        label: "Ingreso",
        day: relativeDayLabel(income.date),
      };
    }
    const draft = this.quickDraft();
    const amountCents = eurosToCents(draft?.amount ?? "");
    if (!draft?.category || !draft.date || amountCents === null) return null;
    const info = this.store.category(draft.category);
    return {
      amount: formatMoney(amountCents),
      icon: info.icon,
      label: info.name,
      day: relativeDayLabel(draft.date),
    };
  });
  /** Mes al que se sumará el ingreso, según la fecha elegida. */
  protected readonly incomeMonth = computed(() => {
    const month = getMonthKey(this.dateText());
    return isValidMonthKey(month) ? monthName(month) : "";
  });
  protected readonly submitLabel = computed(() => {
    if (this.editing()) return "Guardar cambios";
    return this.kind() === "income" ? "Añadir ingreso" : "Añadir gasto";
  });

  constructor() {
    const unregister = inject(ExpenseDialogService).register(this);
    inject(DestroyRef).onDestroy(unregister);

    // Si la lista de categorías cambia y la elegida ya no está, se vuelve a la primera
    // (salvo al editar, que puede conservar la categoría que ya tenía el movimiento).
    effect(() => {
      const categories = this.categories();
      untracked(() => {
        if (this.editing()) return;
        if (!categories.some((item) => item.id === this.category()))
          this.category.set(categories[0]?.id ?? "otros");
      });
    });
  }

  // ---------- Lo que usa el resto de la app (ExpenseDialogService) ----------

  openNew(): void {
    if (this.dialog.open) return;
    this.editingId.set(null);
    this.kind.set("expense");
    this.quickText.set("");
    this.completeVisible.set(false);
    this.dialog.showModal();
    this.focusQuick();
  }

  openEdit(expense: Expense): void {
    this.editingId.set(expense.id);
    this.kind.set("expense");
    this.form.setValue({
      amount: centsToInputString(expense.amountCents),
      date: expense.date,
      note: expense.note,
    });
    this.category.set(expense.category);
    this.completeVisible.set(true);
    this.error.set("");
    // Al abrir, el foco va al botón de cerrar (autofocus del diálogo), como siempre.
    if (!this.dialog.open) this.dialog.showModal();
  }

  openFromLink(link: ExpenseLink): void {
    this.cancelEditing(false);
    this.quickText.set("");
    this.completeVisible.set(true);
    this.form.patchValue({
      amount: centsToInputString(link.amountCents),
      note: link.note,
      date: link.date ?? getTodayIso(),
    });
    const guessed = guessCategoryFromText(link.note, this.categories());
    if (guessed !== null) this.category.set(guessed);
    if (!this.dialog.open) this.dialog.showModal();
    this.focusAmount();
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
    this.kind.set("expense");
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
    this.resetForm({ keepContext: !wasEditing });
  }

  protected selectCategory(category: CategoryKey): void {
    this.category.set(category);
  }

  protected onQuickInput(value: string): void {
    this.quickInput().nativeElement.setCustomValidity("");
    this.error.set("");
    this.quickText.set(value);
  }

  /** Entrada rápida: «12 café», «45 supermercado ayer» o «1500 nómina». */
  protected async addQuickEntry(): Promise<void> {
    if (this.submitting()) return;
    if (this.quickPreview() === null) {
      const input = this.quickInput().nativeElement;
      input.setCustomValidity("Escribe un importe, por ejemplo: 12 café");
      input.reportValidity();
      return;
    }
    this.fillFromQuick();
    await this.submit();
    // Si no se ha podido guardar, se ve el error con todo relleno para reintentarlo.
    if (this.error() !== "") this.completeVisible.set(true);
  }

  /** Pasa al formulario completo lo que ya se había escrito en la entrada rápida. */
  protected openCompleteForm(): void {
    this.fillFromQuick();
    this.quickText.set("");
    this.completeVisible.set(true);
    this.focusAmount();
  }

  protected async submit(): Promise<void> {
    if (this.submitting()) return;
    const input = this.readForm();
    if (!input.ok) {
      this.error.set(input.error);
      return;
    }

    if (this.kind() === "income") {
      await this.submitIncome(input.value);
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

  private async submitIncome(input: NewExpense): Promise<void> {
    this.submitting.set(true);
    const result = await this.incomeService.addIncomeEntry({
      title: input.note,
      amountCents: input.amountCents,
      date: input.date,
    });
    this.submitting.set(false);
    if (!result.ok) {
      this.error.set(result.error);
      return;
    }
    // Muestra el mes del ingreso para que se vea sumado.
    this.store.setSelectedMonth(getMonthKey(result.value.date));
    this.toasts.show(
      `Ingreso añadido: ${formatMoney(result.value.amountCents)} de ${result.value.title}.`,
    );
    this.resetForm({ keepContext: true });
    if (this.dialog.open) this.dialog.close();
  }

  // ---------- Ayudas ----------

  private quickDraft(): QuickEntryDraft | null {
    const { data } = this.store.state();
    return quickEntryDraft(this.quickText(), this.categories(), data.expenses);
  }

  /** Copia al formulario lo entendido en la entrada rápida. */
  private fillFromQuick(): void {
    const income = parseQuickIncome(this.quickText());
    if (income !== null) {
      this.kind.set("income");
      this.form.patchValue({
        amount: income.amount,
        note: income.title,
        date: income.date,
      });
      return;
    }
    const draft = this.quickDraft();
    if (draft === null) return;
    this.kind.set("expense");
    this.form.patchValue({ amount: draft.amount, note: draft.note });
    if (draft.category !== null) this.category.set(draft.category);
    if (draft.date !== null) this.form.controls.date.setValue(draft.date);
  }

  /** Lee el formulario. La validación completa la repiten las acciones. */
  private readForm(): Result<NewExpense> {
    const { amount, date, note } = this.form.getRawValue();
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
      },
    };
  }

  /**
   * Vacía el formulario. Con keepContext se conservan fecha y categoría, útil para
   * anotar varios gastos seguidos.
   */
  private resetForm(options: { keepContext: boolean }): void {
    this.form.patchValue({ amount: "", note: "" });
    this.quickText.set("");
    if (!options.keepContext) {
      this.form.controls.date.setValue(getTodayIso());
      this.category.set(this.categories()[0]?.id ?? "otros");
    }
    this.error.set("");
    this.focusAmount();
  }

  private focusQuick(): void {
    afterNextRender(() => this.quickInput().nativeElement.focus(), {
      injector: this.injector,
    });
  }

  /** El campo puede estar oculto hasta el siguiente pintado: se enfoca después. */
  private focusAmount(): void {
    afterNextRender(() => this.amountInput().nativeElement.focus(), {
      injector: this.injector,
    });
  }
}
