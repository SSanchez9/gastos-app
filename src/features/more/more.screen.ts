import type { AppState } from "../../core/types";
import { getSavingsSummary } from "../../shared/calc";
import { formatMoney } from "../../shared/format";
import { monthName, showToast } from "../../shared/ui";

/** Resumen de cada sección en la pantalla Más. */

export function renderMore(state: AppState): void {
  const month = state.ui.selectedMonth;
  const setText = (id: string, text: string): void => {
    const target = document.getElementById(id);
    if (target) target.textContent = text;
  };
  const savings = getSavingsSummary(state.data, month);
  setText(
    "more-income-state",
    savings.incomeCents === null
      ? `Sin ingresos en ${monthName(month)}`
      : `${formatMoney(savings.incomeCents)} en ${monthName(month)}`,
  );
  const active = (state.data.recurring ?? []).filter((item) => item.active);
  setText(
    "more-recurring-state",
    active.length === 0
      ? "Ninguno activo"
      : `${active.length} ${active.length === 1 ? "activo" : "activos"}, ${formatMoney(
          active.reduce((total, item) => total + item.amountCents, 0),
        )} al mes`,
  );
  const wallets = state.data.wallets ?? [];
  setText(
    "more-wallets-state",
    wallets.length === 0
      ? "Ninguna todavía"
      : `${wallets.length} ${wallets.length === 1 ? "cartera" : "carteras"}`,
  );
  const goals = state.data.goals ?? [];
  setText(
    "more-goals-state",
    goals.length === 0
      ? "Aún no tienes metas"
      : `${goals.length} ${goals.length === 1 ? "meta" : "metas"}`,
  );
  const budget = state.data.budgets?.[month] ?? null;
  setText(
    "more-budget-state",
    budget === null
      ? `Sin límite en ${monthName(month)}`
      : `Límite de ${formatMoney(budget)}`,
  );
}

/** Botón de apariencia (modo claro u oscuro). */
export function mountTheme(): void {
  const themeToggle = document.getElementById("theme-toggle");
  function applyTheme(theme: "light" | "dark", persist: boolean): void {
    document.documentElement.dataset.theme = theme;
    if (themeToggle instanceof HTMLButtonElement) {
      themeToggle.textContent = theme === "dark" ? "Modo oscuro" : "Modo claro";
      themeToggle.setAttribute("aria-pressed", String(theme === "dark"));
      themeToggle.setAttribute("aria-label", "Cambiar tema claro u oscuro");
    }
    if (persist) {
      try {
        localStorage.setItem("boti-theme", theme);
      } catch {
        // El tema se mantiene en esta sesión aunque el almacenamiento esté bloqueado.
      }
    }
  }

  const initialTheme =
    document.documentElement.dataset.theme === "dark" ? "dark" : "light";
  applyTheme(initialTheme, false);
  themeToggle?.addEventListener("click", () => {
    const nextTheme =
      document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    applyTheme(nextTheme, true);
  });
}

/** Evento de instalación de Chrome y Android (no está en los tipos del DOM). */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/** Tarjeta «Instalar Tarro»: aviso de instalación o instrucciones para iPhone. */
export function mountInstallCard(): void {
  const installCard = document.getElementById("install-card");
  const installButton = document.getElementById("install-app");
  const installHint = document.getElementById("install-hint");
  const isStandalone = (): boolean =>
    window.matchMedia("(display-mode: standalone)").matches ||
    ("standalone" in navigator && navigator.standalone === true);
  const isIos =
    /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);
  let installPrompt: BeforeInstallPromptEvent | null = null;

  // Safari en iPhone no tiene aviso de instalación: se explica cómo hacerlo a mano.
  if (installCard && installHint && isIos && !isStandalone()) {
    installHint.textContent =
      "En Safari, pulsa Compartir y después «Añadir a pantalla de inicio».";
    installCard.hidden = false;
  }
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    installPrompt = event as BeforeInstallPromptEvent;
    if (installCard && installButton && !isStandalone()) {
      installCard.hidden = false;
      installButton.hidden = false;
    }
  });
  installButton?.addEventListener("click", () => {
    const prompt = installPrompt;
    if (!prompt) return;
    installPrompt = null;
    void prompt.prompt().then(() =>
      prompt.userChoice.then(({ outcome }) => {
        if (outcome === "accepted" && installCard) installCard.hidden = true;
      }),
    );
  });
  window.addEventListener("appinstalled", () => {
    installPrompt = null;
    if (installCard) installCard.hidden = true;
    showToast("Tarro se ha instalado.");
  });
}
