import "./styles/base.css";
import "./styles/layout.css";
import "./styles/components.css";
import "./styles/screens.css";
import { registerSW } from "virtual:pwa-register";
import { initAuthUi } from "./shared/auth-ui";
import { initBackup } from "./backup";
import { renderAnalysis } from "./features/analysis/analysis.screen";
import { isCategoryFilter } from "./core/config";
import {
  parseExpenseLink,
  stripExpenseLinkParams,
} from "./features/movements/expense-link";
import { getTodayIso, shiftMonth } from "./shared/format";
import { mountBudget, renderBudget } from "./features/budget/budget.screen";
import { mountGoals, renderGoals } from "./features/goals/goals.screen";
import { mountWallets, renderWallets } from "./features/wallets/wallets.screen";
import { registerDueRecurringExpenses } from "./features/recurring/recurring.actions";
import { mountRecurring, renderRecurring } from "./features/recurring/recurring.screen";
import {
  mountCategories,
  renderCategories,
} from "./features/categories/categories.screen";
import { mountIncome, renderIncome } from "./features/income/income.screen";
import {
  cancelEditingIfAny,
  closeExpenseDialog,
  mountExpenseDialog,
  openExpenseFromLink,
  openNewExpense,
} from "./features/movements/expense-dialog";
import { mountMovements, renderMovements } from "./features/movements/movements.screen";
import { renderHome } from "./features/home/home.screen";
import { mountSavings, renderSavings } from "./features/savings/savings.screen";
import { subscribeSession } from "./core/session";
import * as state from "./core/state";
import { initSyncUi } from "./shared/sync-ui";
import type { AppState } from "./core/types";
import {
  dom,
  initCategorySelects,
  renderApp,
  setAmountsHidden,
  showToast,
} from "./shared/ui";

declare global {
  interface Window {
    gastos?: typeof state;
  }
}

// Solo en desarrollo: permite probar el estado desde la consola del navegador.
if (import.meta.env.DEV) {
  window.gastos = state;
}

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

const initialTheme = document.documentElement.dataset.theme === "dark" ? "dark" : "light";
applyTheme(initialTheme, false);
themeToggle?.addEventListener("click", () => {
  const nextTheme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  applyTheme(nextTheme, true);
});

/** Sincroniza toda la pantalla con el estado. */
function render(appState: AppState): void {
  renderApp(appState);
  renderHome(appState);
  renderIncome(appState);
  renderMovements(appState);
  renderBudget(appState);
  renderGoals(appState);
  renderWallets(appState);
  renderRecurring(appState);
  renderCategories(appState);
  renderAnalysis(appState);
  renderSavings(appState);
  syncScreenNavigation();
}

function syncScreenNavigation(): void {
  const current = window.location.hash.slice(1) || "home";
  const available = [...document.querySelectorAll<HTMLElement>("[data-screen]")].some(
    (screen) => screen.dataset["screen"] === current,
  );
  const target = available ? current : "home";
  const navTarget = [
    "income",
    "budget",
    "goals",
    "recurring",
    "wallets",
    "backups",
    "categories",
  ].includes(target)
    ? "more"
    : target;
  // En el móvil, Análisis se abre desde Más.
  const mobileTarget = target === "analysis" ? "more" : navTarget;
  document.querySelectorAll<HTMLElement>("[data-screen]").forEach((screen) => {
    screen.hidden = screen.dataset["screen"] !== target;
  });
  document.querySelectorAll<HTMLAnchorElement>("[data-screen-target]").forEach((link) => {
    const active =
      link.dataset["screenTarget"] ===
      (link.classList.contains("mobile-nav__link") ? mobileTarget : navTarget);
    if (active && link.matches(".nav-link, .mobile-nav__link"))
      link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
    link.classList.toggle(
      "nav-link--active",
      active && link.classList.contains("nav-link"),
    );
    link.classList.toggle(
      "mobile-nav__link--active",
      active && link.classList.contains("mobile-nav__link"),
    );
  });
}

document.addEventListener("click", (event) => {
  if (!(event.target instanceof Element)) return;
  const link = event.target.closest<HTMLAnchorElement>("[data-screen-target]");
  if (!link) return;
  event.preventDefault();
  const screen = link.dataset["screenTarget"];
  if (screen === "add") {
    openNewExpense();
    return;
  }
  closeExpenseDialog();
  if (screen) window.location.hash = screen;
  syncScreenNavigation();
});
window.addEventListener("hashchange", syncScreenNavigation);
dom.eyeToggle.addEventListener("click", () => {
  setAmountsHidden(dom.eyeToggle.getAttribute("aria-pressed") !== "true");
});

// ---------- Movimientos y diálogo de añadir ----------

mountExpenseDialog();
mountMovements();

mountIncome();

mountRecurring();

mountBudget();

mountGoals();

mountWallets();

// ---------- Ahorro ----------

mountSavings();

// ---------- Categorías ----------

mountCategories();

// ---------- Mes y filtro ----------

dom.monthSelect.addEventListener("change", () => {
  if (!state.setSelectedMonth(dom.monthSelect.value)) render(state.getState());
});

for (const [id, delta] of [
  ["month-prev", -1],
  ["month-next", 1],
] as const) {
  document.getElementById(id)?.addEventListener("click", () => {
    const next = shiftMonth(state.getState().ui.selectedMonth, delta);
    if (!state.setSelectedMonth(next)) render(state.getState());
  });
}

// Menús «⋯» de las filas: solo uno abierto; se cierran al pulsar fuera o con Escape.
document.addEventListener(
  "toggle",
  (event) => {
    const menu = event.target;
    if (!(menu instanceof HTMLDetailsElement) || !menu.open || !menu.matches(".row-menu"))
      return;
    document.querySelectorAll<HTMLDetailsElement>(".row-menu[open]").forEach((other) => {
      if (other !== menu) other.open = false;
    });
  },
  true,
);
document.addEventListener("click", (event) => {
  const target = event.target;
  if (!(target instanceof Node)) return;
  document.querySelectorAll<HTMLDetailsElement>(".row-menu[open]").forEach((menu) => {
    if (!menu.contains(target)) menu.open = false;
  });
});
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  const open = document.querySelector<HTMLDetailsElement>(".row-menu[open]");
  if (!open) return;
  open.open = false;
  open.querySelector("summary")?.focus();
});

dom.filterCategory.addEventListener("change", () => {
  const value = dom.filterCategory.value;
  if (!isCategoryFilter(value) || !state.setCategoryFilter(value)) {
    render(state.getState());
  }
});

// ---------- Enlace para añadir un gasto (p. ej. desde Atajos del iPhone) ----------

// ?nuevo=1&importe=12,50&comercio=Mercadona abre «Añadir movimiento» ya relleno.
// Se quita de la URL para que no vuelva a abrirse al recargar, y se usa una sola vez.
let pendingExpenseLink = parseExpenseLink(window.location.search);
const searchWithoutLink = stripExpenseLinkParams(window.location.search);
if (searchWithoutLink !== window.location.search) {
  const { pathname, hash } = window.location;
  history.replaceState(history.state, "", `${pathname}${searchWithoutLink}${hash}`);
}

// ---------- Arranque ----------

initCategorySelects();
dom.date.value = getTodayIso();
let automaticRecurringTrigger = "";
state.subscribe((appState) => {
  render(appState);
  if (pendingExpenseLink !== null && appState.sync.status === "ready") {
    const link = pendingExpenseLink;
    pendingExpenseLink = null;
    openExpenseFromLink(link);
  }
  const month = appState.ui.selectedMonth;
  const trigger = `${appState.sync.status}|${appState.sync.online}|${month}`;
  if (
    appState.sync.status === "ready" &&
    appState.sync.online &&
    trigger !== automaticRecurringTrigger
  ) {
    automaticRecurringTrigger = trigger;
    registerDueRecurringExpenses();
  }
});
render(state.getState());

initBackup({
  onDataReplaced: () => {
    // Si estabas editando un gasto que ya no existe tras importar, se cancela la edición.
    cancelEditingIfAny();
  },
});
initSyncUi();

// Al iniciar sesión se empieza a escuchar la nube; al cerrarla, se borra de memoria.
subscribeSession((session) => {
  if (session.status === "signed-in" && session.user !== null) {
    state.startSync(session.user.uid);
  } else {
    state.stopSync();
    cancelEditingIfAny();
  }
});
initAuthUi();

// ---------- PWA: versión sin conexión, actualizaciones e instalación ----------

// El service worker guarda la app para abrirla sin conexión (en desarrollo no hace
// nada). Una versión nueva no se activa sola: se avisa para no perder un formulario
// a medio rellenar.
const updateBar = document.getElementById("update-bar");
const UPDATE_CHECK_MS = 60 * 60 * 1000;
const updateServiceWorker = registerSW({
  immediate: true,
  onNeedRefresh() {
    if (updateBar) updateBar.hidden = false;
  },
  onOfflineReady() {
    showToast("Tarro ya funciona sin conexión.");
  },
  onRegisteredSW(_url, registration) {
    // Si la app queda abierta mucho tiempo, comprueba de vez en cuando si hay versión nueva.
    if (registration)
      window.setInterval(() => {
        if (navigator.onLine) void registration.update();
      }, UPDATE_CHECK_MS);
  },
});
document.getElementById("update-apply")?.addEventListener("click", () => {
  void updateServiceWorker(true);
});
document.getElementById("update-dismiss")?.addEventListener("click", () => {
  if (updateBar) updateBar.hidden = true;
});

/** Evento de instalación de Chrome y Android (no está en los tipos del DOM). */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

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
