import { DestroyRef, Injectable, inject, signal } from "@angular/core";
import { SwUpdate } from "@angular/service-worker";
import type { VersionEvent } from "@angular/service-worker";
import { ToastService } from "./toast.service";

/** Evento de instalación de Chrome y Android (no está en los tipos del DOM). */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const UPDATE_CHECK_MS = 60 * 60 * 1000;

function isStandalone(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    ("standalone" in navigator && navigator.standalone === true)
  );
}

/**
 * Versión sin conexión, actualizaciones e instalación.
 *
 * El service worker de Angular (ngsw-worker.js, configurado en ngsw-config.json) solo
 * guarda la «carcasa» de cada versión. Una versión nueva no se activa sola: se avisa
 * con la barra «Hay una versión nueva» para no perder un formulario a medio rellenar.
 */
@Injectable({ providedIn: "root" })
export class PwaService {
  private readonly updates = inject(SwUpdate);
  private readonly toasts = inject(ToastService);
  private installPrompt: BeforeInstallPromptEvent | null = null;

  /** Hay una versión nueva descargada y lista. */
  readonly updateReady = signal(false);
  /** Tarjeta «Instalar Tarro» de la pantalla Más. */
  readonly installVisible = signal(false);
  readonly installButtonVisible = signal(false);
  readonly installHint = signal("Ábrela como una app desde tu pantalla de inicio.");

  constructor() {
    const destroyRef = inject(DestroyRef);
    this.watchUpdates(destroyRef);
    this.watchInstall(destroyRef);
  }

  applyUpdate(): void {
    void this.updates.activateUpdate().then(() => document.location.reload());
  }

  dismissUpdate(): void {
    this.updateReady.set(false);
  }

  install(): void {
    const prompt = this.installPrompt;
    if (!prompt) return;
    this.installPrompt = null;
    void prompt.prompt().then(() =>
      prompt.userChoice.then(({ outcome }) => {
        if (outcome === "accepted") this.installVisible.set(false);
      }),
    );
  }

  private watchUpdates(destroyRef: DestroyRef): void {
    // En desarrollo (ng serve) no hay service worker.
    if (!this.updates.isEnabled) return;
    const subscription = this.updates.versionUpdates.subscribe((event: VersionEvent) => {
      if (event.type === "VERSION_READY") this.updateReady.set(true);
    });
    destroyRef.onDestroy(() => subscription.unsubscribe());

    // La primera vez que se instala, avisa de que ya abre sin conexión.
    if ("serviceWorker" in navigator && navigator.serviceWorker.controller === null) {
      navigator.serviceWorker.addEventListener(
        "controllerchange",
        () => this.toasts.show("Tarro ya funciona sin conexión."),
        { once: true },
      );
    }

    // Si la app queda abierta mucho tiempo, comprueba de vez en cuando si hay versión nueva.
    const interval = window.setInterval(() => {
      if (navigator.onLine) void this.updates.checkForUpdate();
    }, UPDATE_CHECK_MS);
    destroyRef.onDestroy(() => window.clearInterval(interval));
  }

  private watchInstall(destroyRef: DestroyRef): void {
    const isIos =
      /iphone|ipad|ipod/i.test(navigator.userAgent) ||
      (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);

    // Safari en iPhone no tiene aviso de instalación: se explica cómo hacerlo a mano.
    if (isIos && !isStandalone()) {
      this.installHint.set(
        "En Safari, pulsa Compartir y después «Añadir a pantalla de inicio».",
      );
      this.installVisible.set(true);
    }

    const onBeforeInstall = (event: Event): void => {
      event.preventDefault();
      this.installPrompt = event as BeforeInstallPromptEvent;
      if (!isStandalone()) {
        this.installVisible.set(true);
        this.installButtonVisible.set(true);
      }
    };
    const onInstalled = (): void => {
      this.installPrompt = null;
      this.installVisible.set(false);
      this.toasts.show("Tarro se ha instalado.");
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    destroyRef.onDestroy(() => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    });
  }
}
