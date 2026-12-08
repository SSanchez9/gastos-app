import {
  ChangeDetectionStrategy,
  Component,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
} from "@angular/core";
import { FormControl, FormGroup, ReactiveFormsModule } from "@angular/forms";
import { RouterLink } from "@angular/router";
import { getCategories } from "../../core/categories";
import { isCategoryKey } from "../../core/config";
import { createEmptyData } from "../../core/storage";
import { StoreService } from "../../core/store.service";
import type { RecurringExpense } from "../../core/types";
import { CategoryBlobComponent } from "../../shared/blob.component";
import { sumCents } from "../../shared/calc";
import {
  centsToInputString,
  eurosToCents,
  formatDate,
  formatMonth,
  getTodayIso,
  shiftMonth,
} from "../../shared/format";
import { MoneyPipe } from "../../shared/format.pipes";
import { IconComponent } from "../../shared/icon.component";
import { closeRowMenu } from "../../shared/row-menus";
import { StatusPillComponent } from "../../shared/status-pill.component";
import type { StatusKind } from "../../shared/status-pill.component";
import { monthTitle } from "../../shared/ui";
import { dueDateOf, isRegisteredIn } from "./recurring";
import { RecurringService } from "./recurring.service";

/** Fila de la línea de tiempo: un gasto fijo, la marca de «Hoy» o el mes siguiente. */
type TimelineRow =
  | {
      kind: "template";
      template: RecurringExpense;
      registered: boolean;
      status: { kind: StatusKind; text: string };
    }
  | { kind: "today"; day: number; remaining: number }
  | { kind: "next"; day: number; month: string; count: number; totalCents: number };

/** Pantalla Gastos fijos del mes elegido. */
@Component({
  selector: "section[appRecurring]",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    RouterLink,
    IconComponent,
    CategoryBlobComponent,
    StatusPillComponent,
    MoneyPipe,
  ],
  host: { class: "app-screen", "aria-labelledby": "recurring-title" },
  templateUrl: "./recurring.component.html",
})
export class RecurringComponent {
  protected readonly store = inject(StoreService);
  private readonly recurringService = inject(RecurringService);
  private readonly injector = inject(Injector);

  protected readonly monthLabel = computed(() => monthTitle(this.store.month()));

  private readonly today = computed(() => {
    const today = getTodayIso();
    return { month: today.slice(0, 7), day: Number(today.slice(8, 10)) };
  });

  private readonly summary = computed(() => {
    const state = this.store.state();
    const month = this.store.month();
    const { month: todayMonth, day: todayDay } = this.today();
    const recurring = state.data.recurring ?? [];
    const unregisteredActive = recurring.filter(
      (template) => template.active && !isRegisteredIn(state, template, month),
    );
    const pending =
      month === todayMonth
        ? unregisteredActive
            .filter((template) => template.dayOfMonth <= todayDay)
            .sort((a, b) => a.dayOfMonth - b.dayOfMonth)[0]
        : undefined;
    const upcoming = unregisteredActive
      .filter(
        (template) =>
          month > todayMonth || (month === todayMonth && template.dayOfMonth > todayDay),
      )
      .sort((a, b) => a.dayOfMonth - b.dayOfMonth)[0];
    const active = recurring.filter((template) => template.active);
    const registered = state.data.expenses.filter(
      (expense) =>
        expense.recurringMonth === month ||
        (expense.date.slice(0, 7) === month && expense.note.startsWith("Pago fijo: ")),
    );
    return {
      recurring,
      unregisteredActive,
      active,
      totalCents: active.reduce((total, template) => total + template.amountCents, 0),
      registeredCents: sumCents(registered),
      nextCharge: upcoming
        ? formatDate(dueDateOf(month, upcoming.dayOfMonth))
        : pending
          ? `Pendiente: ${formatDate(dueDateOf(month, pending.dayOfMonth))}`
          : "Nada pendiente",
    };
  });

  protected readonly totalCents = computed(() => this.summary().totalCents);
  protected readonly registeredCents = computed(() => this.summary().registeredCents);
  protected readonly nextCharge = computed(() => this.summary().nextCharge);
  protected readonly isEmpty = computed(() => this.summary().recurring.length === 0);

  protected readonly timeline = computed<TimelineRow[]>(() => {
    const state = this.store.state();
    const month = this.store.month();
    const { month: todayMonth, day: todayDay } = this.today();
    const { recurring, unregisteredActive, active, totalCents } = this.summary();
    const ordered = [...recurring].sort(
      (a, b) => a.dayOfMonth - b.dayOfMonth || a.name.localeCompare(b.name, "es"),
    );
    const rows: TimelineRow[] = [];
    let todayAdded = false;
    const addToday = (): void => {
      rows.push({
        kind: "today",
        day: todayDay,
        remaining: unregisteredActive.filter((item) => item.dayOfMonth > todayDay).length,
      });
      todayAdded = true;
    };
    for (const template of ordered) {
      if (month === todayMonth && !todayAdded && template.dayOfMonth > todayDay)
        addToday();
      const recorded = state.data.expenses.find(
        (expense) =>
          expense.recurringId === template.id && expense.recurringMonth === month,
      );
      const registered = isRegisteredIn(state, template, month) || recorded !== undefined;
      const dueLabel = formatDate(dueDateOf(month, template.dayOfMonth));
      const status: { kind: StatusKind; text: string } = !template.active
        ? { kind: "paused", text: "Pausado" }
        : registered
          ? {
              kind: "ok",
              text: recorded
                ? `Registrado el ${formatDate(recorded.date)}`
                : "Registrado este mes",
            }
          : month === todayMonth && template.dayOfMonth <= todayDay
            ? { kind: "pending", text: `Pendiente: ${dueLabel}` }
            : { kind: "soon", text: `Próximo: ${dueLabel}` };
      rows.push({ kind: "template", template, registered, status });
    }
    if (month === todayMonth && ordered.length > 0 && !todayAdded) addToday();

    // Anticipa lo que se registrará el mes siguiente.
    if (month >= todayMonth && active.length > 0) {
      rows.push({
        kind: "next",
        day: Math.min(...active.map((item) => item.dayOfMonth)),
        month: formatMonth(shiftMonth(month, 1)),
        count: active.length,
        totalCents,
      });
    }
    return rows;
  });

  /** Categorías para editar un gasto fijo: las de la lista y, si ya no está, la suya. */
  protected categoriesFor(template: RecurringExpense) {
    const list = this.store.categories();
    return list.some((category) => category.id === template.category)
      ? list
      : [...list, this.store.category(template.category)];
  }

  // ---------- Añadir ----------

  protected readonly addOpen = signal(false);
  protected readonly addError = signal("");
  protected readonly addForm = new FormGroup({
    name: new FormControl("", { nonNullable: true }),
    amount: new FormControl("", { nonNullable: true }),
    category: new FormControl("", { nonNullable: true }),
    day: new FormControl("1", { nonNullable: true }),
  });

  /**
   * Categoría con la que empieza el formulario: la primera de las básicas en el orden
   * de siempre (Personal) si está en tu lista; si no, la primera de tu lista.
   */
  private defaultCategory(): string {
    const list = this.store.categories();
    const initial = getCategories(createEmptyData())[0]?.id;
    return list.some((category) => category.id === initial)
      ? (initial ?? "")
      : (list[0]?.id ?? "");
  }

  protected toggleAdd(): void {
    const opening = !this.addOpen();
    this.addOpen.set(opening);
    if (opening) {
      const category = this.addForm.controls.category;
      if (!this.store.categories().some((item) => item.id === category.value))
        category.setValue(this.defaultCategory());
      this.focusAfterRender("#recurring-name");
    }
  }

  protected async add(): Promise<void> {
    this.addError.set("");
    const { name, amount, category, day } = this.addForm.getRawValue();
    const cents = eurosToCents(amount);
    const dayOfMonth = Number(day);
    if (
      !name.trim() ||
      cents === null ||
      !Number.isInteger(dayOfMonth) ||
      dayOfMonth < 1 ||
      dayOfMonth > 28 ||
      !isCategoryKey(category)
    ) {
      this.addError.set("Revisa el nombre, el importe, la categoría y el día (1–28).");
      return;
    }
    const result = await this.recurringService.addRecurringExpense({
      name: name.trim(),
      amountCents: cents,
      category,
      dayOfMonth,
    });
    if (!result.ok) {
      this.addError.set(result.error);
      return;
    }
    // Como al vaciar un formulario HTML: el desplegable vuelve a la primera opción.
    this.addForm.reset({
      name: "",
      amount: "",
      category: this.store.categories()[0]?.id ?? "",
      day: "1",
    });
    this.addOpen.set(false);
  }

  // ---------- Editar en la tarjeta ----------

  protected readonly editingId = signal<string | null>(null);
  protected readonly editError = signal("");
  protected readonly editForm = new FormGroup({
    name: new FormControl("", { nonNullable: true }),
    amount: new FormControl("", { nonNullable: true }),
    category: new FormControl("", { nonNullable: true }),
    day: new FormControl("", { nonNullable: true }),
  });

  protected startEdit(event: Event, template: RecurringExpense): void {
    closeRowMenu(event);
    this.editForm.setValue({
      name: template.name,
      amount: centsToInputString(template.amountCents),
      category: template.category,
      day: String(template.dayOfMonth),
    });
    this.editError.set("");
    this.editingId.set(template.id);
    this.focusAfterRender(`#recurring-name-${CSS.escape(template.id)}`);
  }

  protected cancelEdit(template: RecurringExpense): void {
    this.editingId.set(null);
    this.focusAfterRender(`#recurring-menu-${CSS.escape(template.id)} summary`);
  }

  protected async save(template: RecurringExpense): Promise<void> {
    const { name, amount, category, day } = this.editForm.getRawValue();
    const amountCents = eurosToCents(amount);
    const dayOfMonth = Number(day);
    if (
      !name.trim() ||
      amountCents === null ||
      !Number.isInteger(dayOfMonth) ||
      dayOfMonth < 1 ||
      dayOfMonth > 28 ||
      !isCategoryKey(category)
    ) {
      this.editError.set("Revisa el título, el importe, la categoría y el día (1–28).");
      return;
    }
    this.editError.set("");
    const result = await this.recurringService.updateRecurringExpense(template.id, {
      name,
      amountCents,
      category,
      dayOfMonth,
    });
    if (result.ok) this.editingId.set(null);
    else this.editError.set(result.error);
  }

  // ---------- Menú «⋯» ----------

  protected async run(event: Event, template: RecurringExpense): Promise<void> {
    closeRowMenu(event);
    const result = await this.recurringService.registerRecurringExpense(template.id);
    if (!result.ok) window.alert(result.error);
  }

  protected async toggleActive(event: Event, template: RecurringExpense): Promise<void> {
    closeRowMenu(event);
    const result = await this.recurringService.updateRecurringExpense(template.id, {
      active: !template.active,
    });
    if (!result.ok) window.alert(result.error);
  }

  protected async remove(event: Event, template: RecurringExpense): Promise<void> {
    closeRowMenu(event);
    const result = await this.recurringService.deleteRecurringExpense(template.id);
    if (!result.ok) window.alert(result.error);
  }

  private focusAfterRender(selector: string): void {
    afterNextRender(() => document.querySelector<HTMLElement>(selector)?.focus(), {
      injector: this.injector,
    });
  }
}
