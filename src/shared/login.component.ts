import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from "@angular/core";
import { SessionService } from "../core/session.service";

/** Pantalla de acceso con Google, visible cuando no hay una sesión activa. */
@Component({
  selector: "main[appLogin]",
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: "login", id: "login-screen" },
  template: `
    <section class="login__panel" aria-labelledby="login-title">
      <img class="login__logo" src="favicon.svg" alt="" width="96" height="96" />
      <h1 class="login__title" id="login-title" translate="no">Tarro</h1>
      <p class="login__tagline">Tus gastos, tus ingresos y lo que ahorras cada mes.</p>
      <p class="hint" id="login-status" role="status">{{ status() }}</p>
      <p class="form__error" id="login-error" role="alert" [hidden]="error() === ''">
        {{ error() }}
      </p>
      <button
        class="button button--block"
        type="button"
        id="sign-in"
        [hidden]="!canSignIn()"
        [disabled]="busy()"
        (click)="signIn()"
      >
        Entrar con Google
      </button>
    </section>
  `,
})
export class LoginComponent {
  private readonly sessions = inject(SessionService);
  protected readonly busy = signal(false);
  private readonly signInError = signal("");

  protected readonly error = computed(
    () => this.signInError() || this.sessions.startupError(),
  );
  protected readonly status = computed(() =>
    this.sessions.session().status === "loading"
      ? "Comprobando sesión…"
      : "Inicia sesión con tu cuenta de Google para acceder a tus gastos.",
  );
  protected readonly canSignIn = computed(
    () => this.sessions.session().status === "signed-out" && !this.sessions.configMissing,
  );

  protected async signIn(): Promise<void> {
    this.signInError.set("");
    this.busy.set(true);
    // signIn abre Google antes de cualquier espera: así cuenta como acción del usuario.
    const result = await this.sessions.signIn();
    this.busy.set(false);
    if (!result.ok) this.signInError.set(result.error);
    // Si todo va bien, watchAuthState actualiza la sesión y la pantalla.
  }
}
