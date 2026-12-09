import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from "@angular/core";
import { FormControl, FormGroup, ReactiveFormsModule } from "@angular/forms";
import { RouterLink } from "@angular/router";
import { StoreService } from "../../core/store.service";
import { eurosToCents, formatDate, formatPercent } from "../../shared/format";
import { MoneyPipe, ShortDatePipe } from "../../shared/format.pipes";
import { IconComponent } from "../../shared/icon.component";
import { StatusPillComponent } from "../../shared/status-pill.component";
import { GoalsService } from "./goals.service";

/** Pantalla Metas de ahorro. */
@Component({
  selector: "section[appGoals]",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    RouterLink,
    IconComponent,
    StatusPillComponent,
    MoneyPipe,
    ShortDatePipe,
  ],
  host: { class: "app-screen", "aria-labelledby": "goals-title" },
  templateUrl: "./goals.component.html",
})
export class GoalsComponent {
  private readonly store = inject(StoreService);
  private readonly goalsService = inject(GoalsService);

  protected readonly goals = computed(() =>
    (this.store.data().goals ?? []).map((goal) => {
      const progress = Math.min(100, (goal.savedCents / goal.targetCents) * 100);
      const contributions = goal.contributions ?? [];
      const last = contributions.at(-1);
      return {
        goal,
        progress: `${progress}%`,
        rounded: Math.round(progress),
        pct: formatPercent(Math.round(progress)),
        done: goal.savedCents >= goal.targetCents,
        history:
          last === undefined
            ? "Sin aportaciones registradas"
            : `${contributions.length} ${contributions.length === 1 ? "aportación" : "aportaciones"}, la última el ${formatDate(last.date)}`,
      };
    }),
  );

  // ---------- Nueva meta ----------

  protected readonly form = new FormGroup({
    name: new FormControl("", { nonNullable: true }),
    target: new FormControl("", { nonNullable: true }),
    date: new FormControl("", { nonNullable: true }),
  });
  protected readonly error = signal("");

  protected async add(): Promise<void> {
    this.error.set("");
    const name = this.form.controls.name.value.trim();
    const cents = eurosToCents(this.form.controls.target.value);
    const dueDate = this.form.controls.date.value || null;
    if (!name || cents === null) {
      this.error.set("Añade un nombre y un importe objetivo válido.");
      return;
    }
    const result = await this.goalsService.addSavingsGoal({
      name,
      targetCents: cents,
      dueDate,
    });
    if (!result.ok) this.error.set(result.error);
    else this.form.reset();
  }

  // ---------- Aportar y borrar ----------

  protected async contribute(id: string, input: HTMLInputElement): Promise<void> {
    const cents = eurosToCents(input.value);
    if (cents === null) {
      input.reportValidity();
      input.focus();
      return;
    }
    const result = await this.goalsService.contributeToGoal(id, cents);
    if (!result.ok) window.alert(result.error);
    else input.value = "";
  }

  protected async remove(id: string): Promise<void> {
    if (!window.confirm("¿Eliminar esta meta de ahorro?")) return;
    const result = await this.goalsService.deleteSavingsGoal(id);
    if (!result.ok) window.alert(result.error);
  }
}
