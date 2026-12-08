import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { RouterLink } from "@angular/router";
import { SessionService } from "../../core/session.service";
import { StoreService } from "../../core/store.service";
import { BlobComponent } from "../../shared/blob.component";
import { getSavingsSummary } from "../../shared/calc";
import { formatMoney } from "../../shared/format";
import { IconComponent } from "../../shared/icon.component";
import { PwaService } from "../../shared/pwa.service";
import { ThemeService } from "../../shared/theme.service";
import { monthName, plural } from "../../shared/ui";

/** Pantalla Más: resumen de cada sección, cuenta, apariencia e instalación. */
@Component({
  selector: "section[appMore]",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, IconComponent, BlobComponent],
  host: { class: "app-screen", "aria-labelledby": "more-title" },
  templateUrl: "./more.component.html",
})
export class MoreComponent {
  private readonly store = inject(StoreService);
  private readonly sessions = inject(SessionService);
  protected readonly theme = inject(ThemeService);
  protected readonly pwa = inject(PwaService);

  protected readonly email = computed(() => {
    const user = this.sessions.session().user;
    return user?.email ?? user?.displayName ?? "";
  });

  protected readonly incomeState = computed(() => {
    const month = this.store.month();
    const savings = getSavingsSummary(this.store.data(), month);
    return savings.incomeCents === null
      ? `Sin ingresos en ${monthName(month)}`
      : `${formatMoney(savings.incomeCents)} en ${monthName(month)}`;
  });

  protected readonly recurringState = computed(() => {
    const active = (this.store.data().recurring ?? []).filter((item) => item.active);
    return active.length === 0
      ? "Ninguno activo"
      : `${active.length} ${active.length === 1 ? "activo" : "activos"}, ${formatMoney(
          active.reduce((total, item) => total + item.amountCents, 0),
        )} al mes`;
  });

  protected readonly walletsState = computed(() => {
    const count = (this.store.data().wallets ?? []).length;
    return count === 0 ? "Ninguna todavía" : plural(count, "cartera", "carteras");
  });

  protected readonly categoriesState = computed(() =>
    plural(this.store.categories().length, "categoría", "categorías"),
  );

  protected readonly goalsState = computed(() => {
    const count = (this.store.data().goals ?? []).length;
    return count === 0 ? "Aún no tienes metas" : plural(count, "meta", "metas");
  });

  protected readonly budgetState = computed(() => {
    const month = this.store.month();
    const budget = this.store.data().budgets?.[month] ?? null;
    return budget === null
      ? `Sin límite en ${monthName(month)}`
      : `Límite de ${formatMoney(budget)}`;
  });

  protected async signOut(): Promise<void> {
    const result = await this.sessions.signOut();
    if (!result.ok) window.alert(result.error);
  }
}
