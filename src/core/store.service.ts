import { DestroyRef, Injectable, computed, inject, signal } from "@angular/core";
import { RepositoryService } from "../firebase/repository.service";
import type { FinanceSettings } from "../firebase/repository.service";
import { getCurrentMonthKey, isValidMonthKey } from "../shared/format";
import { findCategory, getCategories } from "./categories";
import { isCategoryKey } from "./config";
import { createEmptyData } from "./storage";
import type {
  AppState,
  CategoryFilter,
  CategoryKey,
  MonthKey,
  Result,
  SyncState,
  UserCategory,
} from "./types";

function isOnline(): boolean {
  return typeof navigator === "undefined" ? true : navigator.onLine;
}

/**
 * El almacén de la app: guarda el estado en un signal, coordina la sincronización con
 * Firestore y decide cuándo se puede escribir (`requireWritable`).
 *
 * Solo este servicio cambia el estado (`publish` es privado). Los componentes leen sus
 * signals y escriben a través del servicio de su funcionalidad (`IncomeService`,
 * `MovementsService`…), que valida y guarda con `saveFinancialSettings` o con
 * `RepositoryService`.
 */
@Injectable({ providedIn: "root" })
export class StoreService {
  private readonly repository = inject(RepositoryService);

  private readonly current = signal<AppState>({
    data: createEmptyData(),
    ui: { selectedMonth: getCurrentMonthKey(), categoryFilter: "all" },
    sync: { status: "signed-out", online: isOnline(), error: null },
  });

  /** Estado completo, de solo lectura. */
  readonly state = this.current.asReadonly();
  readonly data = computed(() => this.current().data);
  readonly sync = computed(() => this.current().sync);
  readonly month = computed(() => this.current().ui.selectedMonth);
  readonly categoryFilter = computed(() => this.current().ui.categoryFilter);
  readonly ready = computed(() => this.current().sync.status === "ready");

  /** Categorías de la persona (o las calculadas si aún no hay lista guardada). */
  readonly categories = computed(() => getCategories(this.current().data));

  private currentUserId: string | null = null;
  private stopWatching: (() => void) | null = null;
  /** Se incrementa en cada arranque o parada para ignorar avisos de escuchas antiguas. */
  private syncGeneration = 0;

  constructor() {
    if (typeof window === "undefined") return;
    const online = (): void => this.setSync({ online: true });
    const offline = (): void => this.setSync({ online: false });
    window.addEventListener("online", online);
    window.addEventListener("offline", offline);
    inject(DestroyRef).onDestroy(() => {
      window.removeEventListener("online", online);
      window.removeEventListener("offline", offline);
      this.stopWatching?.();
    });
  }

  /** Nombre, icono y color de una categoría (también si ya no está en la lista). */
  category(id: CategoryKey): UserCategory {
    return findCategory(this.categories(), id);
  }

  private publish(next: AppState): void {
    this.current.set(next);
  }

  private setSync(patch: Partial<SyncState>): void {
    const state = this.current();
    this.publish({ ...state, sync: { ...state.sync, ...patch } });
  }

  // ---------- Sincronización con Firestore ----------

  /** Empieza a escuchar los datos del usuario. Se llama al iniciar sesión. */
  startSync(userId: string): void {
    if (this.currentUserId === userId && this.current().sync.status !== "error") return;

    this.stopWatching?.();
    this.currentUserId = userId;
    this.syncGeneration += 1;
    const generation = this.syncGeneration;
    const isCurrent = (): boolean => generation === this.syncGeneration;

    let expensesReady = false;
    let incomesReady = false;
    let financeReady = false;

    const initial = this.current();
    this.publish({
      ...initial,
      data: createEmptyData(),
      sync: { ...initial.sync, status: "loading", error: null },
    });

    const markReady = (): void => {
      if (expensesReady && incomesReady && financeReady)
        this.setSync({ status: "ready", error: null });
    };

    const fail = (message: string): void => {
      if (!isCurrent()) return;
      this.setSync({ status: "error", error: message });
    };

    const stopExpenses = this.repository.watchExpenses(
      userId,
      (expenses) => {
        if (!isCurrent()) return;
        expensesReady = true;
        const state = this.current();
        this.publish({ ...state, data: { ...state.data, expenses } });
        markReady();
      },
      fail,
    );

    const stopIncomes = this.repository.watchMonthlyIncomes(
      userId,
      (income) => {
        if (!isCurrent()) return;
        incomesReady = true;
        const state = this.current();
        this.publish({ ...state, data: { ...state.data, income } });
        markReady();
      },
      fail,
    );

    const stopFinance = this.repository.watchFinanceSettings(
      userId,
      (settings) => {
        if (!isCurrent()) return;
        financeReady = true;
        const state = this.current();
        this.publish({ ...state, data: { ...state.data, ...settings } });
        markReady();
      },
      fail,
    );

    this.stopWatching = () => {
      stopExpenses();
      stopIncomes();
      stopFinance();
    };
  }

  /** Deja de escuchar y borra los datos de memoria. Se llama al cerrar sesión. */
  stopSync(): void {
    this.syncGeneration += 1;
    this.stopWatching?.();
    this.stopWatching = null;
    this.currentUserId = null;
    this.publish({
      ...this.current(),
      data: createEmptyData(),
      sync: { status: "signed-out", online: isOnline(), error: null },
    });
  }

  /** Vuelve a intentar la carga tras un error. */
  retrySync(): void {
    const userId = this.currentUserId;
    if (userId === null) return;
    this.currentUserId = null;
    this.startSync(userId);
  }

  // ---------- Escrituras ----------

  /** Solo se escribe con sesión, datos cargados y conexión: evita pisar datos sin ver. */
  requireWritable(): Result<string> {
    const { sync } = this.current();
    if (this.currentUserId === null) {
      return { ok: false, error: "Inicia sesión para guardar cambios." };
    }
    if (sync.status !== "ready") {
      return {
        ok: false,
        error: "Tus datos todavía no se han cargado. Espera un momento.",
      };
    }
    if (!sync.online) {
      return { ok: false, error: "Sin conexión: no se pueden guardar cambios." };
    }
    return { ok: true, value: this.currentUserId };
  }

  /**
   * Guarda los ajustes financieros (`finance/settings`) tras comprobar que se puede
   * escribir. Los servicios de cada funcionalidad pasan por aquí.
   */
  async saveFinancialSettings(patch: Partial<FinanceSettings>): Promise<Result<null>> {
    const writable = this.requireWritable();
    if (!writable.ok) return writable;
    const { data } = this.current();
    const settings: FinanceSettings = {
      budgets: patch.budgets ?? data.budgets ?? {},
      goals: patch.goals ?? data.goals ?? [],
      recurring: patch.recurring ?? data.recurring ?? [],
      wallets: patch.wallets ?? data.wallets ?? [],
      transfers: patch.transfers ?? data.transfers ?? [],
      incomeEntries: patch.incomeEntries ?? data.incomeEntries ?? [],
      migratedIncomeMonths: patch.migratedIncomeMonths ?? data.migratedIncomeMonths ?? [],
      categories: patch.categories ?? data.categories,
      savings: patch.savings ?? data.savings,
    };
    const saved = await this.repository.saveFinanceSettings(writable.value, settings);
    if (saved.ok) {
      const state = this.current();
      this.publish({ ...state, data: { ...state.data, ...settings } });
    }
    return saved;
  }

  // ---------- Ajustes de pantalla (no se guardan) ----------

  setSelectedMonth(month: MonthKey): boolean {
    if (!isValidMonthKey(month)) return false;
    const state = this.current();
    this.publish({ ...state, ui: { ...state.ui, selectedMonth: month } });
    return true;
  }

  setCategoryFilter(filter: CategoryFilter): boolean {
    if (filter !== "all" && !isCategoryKey(filter)) return false;
    const state = this.current();
    this.publish({ ...state, ui: { ...state.ui, categoryFilter: filter } });
    return true;
  }
}
