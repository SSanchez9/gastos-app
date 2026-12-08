import { Injectable, signal } from "@angular/core";

type Theme = "light" | "dark";

/**
 * Modo claro u oscuro. El tema inicial lo pone el script de index.html (preferencia
 * guardada o `prefers-color-scheme`) antes de pintar, para que no parpadee.
 */
@Injectable({ providedIn: "root" })
export class ThemeService {
  readonly theme = signal<Theme>(
    document.documentElement.dataset["theme"] === "dark" ? "dark" : "light",
  );

  toggle(): void {
    const next: Theme = this.theme() === "dark" ? "light" : "dark";
    this.theme.set(next);
    document.documentElement.dataset["theme"] = next;
    try {
      localStorage.setItem("boti-theme", next);
    } catch {
      // El tema se mantiene en esta sesión aunque el almacenamiento esté bloqueado.
    }
  }
}
