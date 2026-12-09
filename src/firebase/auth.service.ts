import { Injectable, Injector, inject } from "@angular/core";
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from "firebase/auth";
import type { Auth, User } from "firebase/auth";
import type { Result, SessionUser } from "../core/types";
import { describeAuthError } from "./auth-errors";
import { FIREBASE_AUTH } from "./firebase.providers";

function toSessionUser(user: User): SessionUser {
  return { uid: user.uid, email: user.email, displayName: user.displayName };
}

/** Acceso con Google mediante Firebase Authentication. */
@Injectable({ providedIn: "root" })
export class AuthService {
  private readonly injector = inject(Injector);

  /**
   * Auth se pide al usarlo, no al crear el servicio: si falta la configuración de
   * Firebase, la app muestra el aviso sin llegar a crear el cliente.
   */
  private get auth(): Auth {
    return this.injector.get(FIREBASE_AUTH);
  }

  /**
   * Abre la ventana de Google. Debe llamarse directamente desde un clic del usuario
   * (sin esperas antes), o el navegador bloqueará la ventana emergente.
   */
  async signInWithGoogle(): Promise<Result<SessionUser>> {
    try {
      const provider = new GoogleAuthProvider();
      // Ofrece elegir cuenta aunque el móvil tenga varias abiertas.
      provider.setCustomParameters({ prompt: "select_account" });
      const credential = await signInWithPopup(this.auth, provider);
      return { ok: true, value: toSessionUser(credential.user) };
    } catch (error) {
      return { ok: false, error: describeAuthError(error) };
    }
  }

  async signOut(): Promise<Result<null>> {
    try {
      await signOut(this.auth);
      return { ok: true, value: null };
    } catch {
      return { ok: false, error: "No se pudo cerrar la sesión. Inténtalo de nuevo." };
    }
  }

  /** Avisa al arrancar y en cada cambio de sesión. Devuelve la función para darse de baja. */
  watchAuthState(
    onChange: (user: SessionUser | null) => void,
    onError: (message: string) => void,
  ): () => void {
    return onAuthStateChanged(
      this.auth,
      (user) => onChange(user === null ? null : toSessionUser(user)),
      () => onError("No se pudo comprobar la sesión."),
    );
  }
}
