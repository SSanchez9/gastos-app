import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { StoreService } from "../core/store.service";
import { IconComponent } from "./icon.component";
import { describeSync } from "./sync-status";

/**
 * Aviso de carga, error o falta de conexión. Mientras no hay datos, la pantalla lo
 * muestra en lugar de estados vacíos que harían pensar que no tienes movimientos
 * (ver `.app-shell[data-sync]` en layout.css).
 */
@Component({
  selector: "div[appSyncBanner]",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent],
  host: {
    class: "alert",
    id: "sync-banner",
    role: "status",
    "[hidden]": "notice() === null",
    "[attr.data-kind]": "kind()",
  },
  template: `
    <svg class="icon alert__icon alert__icon--offline" appIcon="wifi-off"></svg>
    <svg class="icon alert__icon alert__icon--loading" appIcon="loader"></svg>
    <svg class="icon alert__icon alert__icon--error" appIcon="alert"></svg>
    <span class="alert__text">
      <span id="sync-message">{{ notice()?.message ?? "" }}</span>
      <span class="alert__hint">Aparecerán en cuanto vuelvas a tener conexión.</span>
    </span>
    <button
      class="button button--ghost button--small"
      type="button"
      id="sync-retry"
      [hidden]="!notice()?.showRetry"
      (click)="store.retrySync()"
    >
      Reintentar
    </button>
  `,
})
export class SyncBannerComponent {
  protected readonly store = inject(StoreService);
  protected readonly notice = computed(() => describeSync(this.store.sync()));
  protected readonly kind = computed(() => {
    const sync = this.store.sync();
    if (!sync.online) return "offline";
    return sync.status === "error" ? "error" : "loading";
  });
}
