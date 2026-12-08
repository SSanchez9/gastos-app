import { DestroyRef, Injectable, computed, inject, signal } from "@angular/core";
import { AuthService } from "../firebase/auth.service";
import { isFirebaseConfigured } from "../firebase/config";
import type { Result, SessionUser } from "./types";

export type SessionStatus = "loading" | "signed-out" | "signed-in";

export interface Session {
  status: SessionStatus;
  user: SessionUser | null;
}

/** Sesión de Google como signal: arranca `watchAuthState` y ofrece entrar y salir. */
@Injectable({ providedIn: "root" })
export class SessionService {
  private readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly current = signal<Session>({ status: "loading", user: null });

  readonly session = this.current.asReadonly();
  readonly signedIn = computed(() => this.current().status === "signed-in");
  readonly configMissing = !isFirebaseConfigured();
  /** Error al comprobar la sesión o por falta de configuración. */
  readonly startupError = signal("");

  /** Empieza a escuchar la sesión de Firebase. Se llama una vez al arrancar. */
  watch(): void {
    if (this.configMissing) {
      this.current.set({ status: "signed-out", user: null });
      this.startupError.set(
        "Falta la configuración de Firebase: edita src/firebase/config.ts con los datos de tu proyecto.",
      );
      return;
    }
    const unsubscribe = this.auth.watchAuthState(
      (user) =>
        this.current.set(
          user === null
            ? { status: "signed-out", user: null }
            : { status: "signed-in", user },
        ),
      (message) => {
        this.current.set({ status: "signed-out", user: null });
        this.startupError.set(message);
      },
    );
    this.destroyRef.onDestroy(unsubscribe);
  }

  /** Abre la ventana de Google: debe llamarse directamente desde un clic. */
  signIn(): Promise<Result<SessionUser>> {
    return this.auth.signInWithGoogle();
  }

  signOut(): Promise<Result<null>> {
    return this.auth.signOut();
  }
}
