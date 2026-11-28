import {
  FALLBACK_CATEGORY,
  MISSING_CATEGORY_ERROR,
  createCategory,
  getCategories,
  isAvailableCategory,
  planCategoryDeletion,
  renameCategory as renameInList,
} from "./categories";
import { isCategoryKey } from "./config";
import { createLegacyIncomeMigration } from "../shared/calc";
import * as repository from "../firebase/repository";
import { getCurrentMonthKey, isValidIsoDate, isValidMonthKey } from "../shared/format";
import { createEmptyData } from "./storage";
import type {
  AppData,
  AppState,
  CategoryFilter,
  CategoryKey,
  Expense,
  MonthKey,
  NewExpense,
  Result,
  SyncState,
  IncomeEntry,
} from "./types";
import { validateAmount, validateExpenseInput } from "./validate";

type Listener = (state: AppState) => void;

function isOnline(): boolean {
  return typeof navigator === "undefined" ? true : navigator.onLine;
}

let state: AppState = {
  data: createEmptyData(),
  ui: { selectedMonth: getCurrentMonthKey(), categoryFilter: "all" },
  sync: { status: "signed-out", online: isOnline(), error: null },
};

const listeners = new Set<Listener>();
let currentUserId: string | null = null;
let stopWatching: (() => void) | null = null;
/** Se incrementa en cada arranque o parada para ignorar avisos de escuchas antiguas. */
let syncGeneration = 0;

/** Estado actual. Solo lectura: para cambiarlo, usa las acciones de este archivo. */
export function getState(): AppState {
  return state;
}

/** Avisa en cada cambio. Devuelve una función para darse de baja. */
export function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function publish(next: AppState): void {
  state = next;
  for (const listener of listeners) listener(state);
}

function setSync(patch: Partial<SyncState>): void {
  publish({ ...state, sync: { ...state.sync, ...patch } });
}

// ---------- Sincronización con Firestore ----------

/** Empieza a escuchar los datos del usuario. Se llama al iniciar sesión. */
export function startSync(userId: string): void {
  if (currentUserId === userId && state.sync.status !== "error") return;

  stopWatching?.();
  currentUserId = userId;
  syncGeneration += 1;
  const generation = syncGeneration;

  let expensesReady = false;
  let incomesReady = false;
  let financeReady = false;

  publish({
    ...state,
    data: createEmptyData(),
    sync: { ...state.sync, status: "loading", error: null },
  });

  const markReady = (): void => {
    if (expensesReady && incomesReady && financeReady)
      setSync({ status: "ready", error: null });
  };

  const fail = (message: string): void => {
    if (generation !== syncGeneration) return;
    setSync({ status: "error", error: message });
  };

  const stopExpenses = repository.watchExpenses(
    userId,
    (expenses) => {
      if (generation !== syncGeneration) return;
      expensesReady = true;
      publish({ ...state, data: { ...state.data, expenses } });
      markReady();
    },
    fail,
  );

  const stopIncomes = repository.watchMonthlyIncomes(
    userId,
    (income) => {
      if (generation !== syncGeneration) return;
      incomesReady = true;
      publish({ ...state, data: { ...state.data, income } });
      markReady();
    },
    fail,
  );

  const stopFinance = repository.watchFinanceSettings(
    userId,
    (settings) => {
      if (generation !== syncGeneration) return;
      financeReady = true;
      publish({ ...state, data: { ...state.data, ...settings } });
      markReady();
    },
    fail,
  );

  stopWatching = () => {
    stopExpenses();
    stopIncomes();
    stopFinance();
  };
}

/** Deja de escuchar y borra los datos de memoria. Se llama al cerrar sesión. */
export function stopSync(): void {
  syncGeneration += 1;
  stopWatching?.();
  stopWatching = null;
  currentUserId = null;
  publish({
    ...state,
    data: createEmptyData(),
    sync: { status: "signed-out", online: isOnline(), error: null },
  });
}

/** Vuelve a intentar la carga tras un error. */
export function retrySync(): void {
  const userId = currentUserId;
  if (userId === null) return;
  currentUserId = null;
  startSync(userId);
}

if (typeof window !== "undefined") {
  window.addEventListener("online", () => setSync({ online: true }));
  window.addEventListener("offline", () => setSync({ online: false }));
}

/** Solo se escribe con sesión, datos cargados y conexión: evita pisar datos sin ver. */
export function requireWritable(): Result<string> {
  if (currentUserId === null) {
    return { ok: false, error: "Inicia sesión para guardar cambios." };
  }
  if (state.sync.status !== "ready") {
    return {
      ok: false,
      error: "Tus datos todavía no se han cargado. Espera un momento.",
    };
  }
  if (!state.sync.online) {
    return { ok: false, error: "Sin conexión: no se pueden guardar cambios." };
  }
  return { ok: true, value: currentUserId };
}

// ---------- Gastos ----------

export async function addExpense(input: NewExpense): Promise<Result<Expense>> {
  const writable = requireWritable();
  if (!writable.ok) return writable;

  const checked = validateExpenseInput(input);
  if (!checked.ok) return checked;
  if (!isAvailableCategory(state.data, checked.value.category))
    return { ok: false, error: MISSING_CATEGORY_ERROR };
  if (
    input.walletId &&
    !(state.data.wallets ?? []).some((wallet) => wallet.id === input.walletId)
  )
    return { ok: false, error: "La cartera seleccionada ya no existe." };

  const now = Date.now();
  const expense: Expense = {
    ...checked.value,
    id: crypto.randomUUID(),
    createdAt: now,
    updatedAt: now,
  };

  const saved = await repository.createExpense(writable.value, expense);
  return saved.ok ? { ok: true, value: expense } : saved;
}

export async function updateExpense(
  id: string,
  input: NewExpense,
): Promise<Result<Expense>> {
  const writable = requireWritable();
  if (!writable.ok) return writable;

  const existing = state.data.expenses.find((expense) => expense.id === id);
  if (existing === undefined) return { ok: false, error: "El gasto no existe." };

  const checked = validateExpenseInput(input);
  if (!checked.ok) return checked;
  // Se puede conservar la categoría que ya tenía; cambiarla exige una de la lista.
  if (
    checked.value.category !== existing.category &&
    !isAvailableCategory(state.data, checked.value.category)
  )
    return { ok: false, error: MISSING_CATEGORY_ERROR };
  if (
    input.walletId &&
    !(state.data.wallets ?? []).some((wallet) => wallet.id === input.walletId)
  )
    return { ok: false, error: "La cartera seleccionada ya no existe." };

  const updated: Expense = { ...existing, ...checked.value, updatedAt: Date.now() };
  const saved = await repository.updateExpense(writable.value, updated);
  return saved.ok ? { ok: true, value: updated } : saved;
}

export async function deleteExpense(id: string): Promise<Result<null>> {
  const writable = requireWritable();
  if (!writable.ok) return writable;

  if (!state.data.expenses.some((expense) => expense.id === id)) {
    return { ok: false, error: "El gasto no existe." };
  }
  return repository.deleteExpense(writable.value, id);
}

// ---------- Sueldo (uno por mes, sin valor por defecto) ----------

export async function setIncome(month: MonthKey, cents: number): Promise<Result<number>> {
  const writable = requireWritable();
  if (!writable.ok) return writable;

  if (!isValidMonthKey(month)) return { ok: false, error: "El mes no es válido." };
  const checked = validateAmount(cents);
  if (!checked.ok) return checked;

  const saved = await repository.saveMonthlyIncome(writable.value, month, cents);
  if (!saved.ok) return saved;
  if ((state.data.migratedIncomeMonths ?? []).includes(month)) {
    const entryId = `legacy-income:${month}`;
    const incomeEntries = (state.data.incomeEntries ?? []).map((entry) =>
      entry.id === entryId
        ? { ...entry, amountCents: cents, updatedAt: Date.now() }
        : entry,
    );
    const settingsSaved = await saveFinancialSettings({ incomeEntries });
    if (!settingsSaved.ok) return settingsSaved;
  }
  return checked;
}

export async function clearIncome(month: MonthKey): Promise<Result<null>> {
  const writable = requireWritable();
  if (!writable.ok) return writable;
  const deleted = await repository.deleteMonthlyIncome(writable.value, month);
  if (!deleted.ok) return deleted;
  if ((state.data.migratedIncomeMonths ?? []).includes(month)) {
    return saveFinancialSettings({
      incomeEntries: (state.data.incomeEntries ?? []).filter(
        (entry) => entry.id !== `legacy-income:${month}`,
      ),
      migratedIncomeMonths: (state.data.migratedIncomeMonths ?? []).filter(
        (item) => item !== month,
      ),
    });
  }
  return deleted;
}

export async function addIncomeEntry(
  input: Omit<IncomeEntry, "id" | "createdAt" | "updatedAt">,
): Promise<Result<IncomeEntry>> {
  const writable = requireWritable();
  if (!writable.ok) return writable;
  const title = input.title.trim();
  if (
    !title ||
    title.length > 80 ||
    !Number.isSafeInteger(input.amountCents) ||
    input.amountCents <= 0 ||
    !isValidIsoDate(input.date)
  )
    return { ok: false, error: "Revisa el título, el importe y la fecha del ingreso." };
  const now = Date.now();
  const entry: IncomeEntry = {
    ...input,
    title,
    id: crypto.randomUUID(),
    createdAt: now,
    updatedAt: now,
  };
  const saved = await saveFinancialSettings({
    incomeEntries: [...(state.data.incomeEntries ?? []), entry],
  });
  return saved.ok ? { ok: true, value: entry } : saved;
}

export async function updateIncomeEntry(
  id: string,
  patch: Pick<IncomeEntry, "title" | "amountCents" | "date">,
): Promise<Result<null>> {
  if (!(state.data.incomeEntries ?? []).some((entry) => entry.id === id))
    return { ok: false, error: "No encontramos ese ingreso." };
  const title = patch.title.trim();
  if (
    !title ||
    title.length > 80 ||
    !Number.isSafeInteger(patch.amountCents) ||
    patch.amountCents <= 0 ||
    !isValidIsoDate(patch.date)
  )
    return { ok: false, error: "Revisa el título, el importe y la fecha del ingreso." };
  return saveFinancialSettings({
    incomeEntries: (state.data.incomeEntries ?? []).map((entry) =>
      entry.id === id ? { ...entry, ...patch, title, updatedAt: Date.now() } : entry,
    ),
  });
}

export function deleteIncomeEntry(id: string): Promise<Result<null>> {
  const entry = (state.data.incomeEntries ?? []).find((item) => item.id === id);
  const migratedIncomeMonths = entry?.legacySourceMonth
    ? (state.data.migratedIncomeMonths ?? []).filter(
        (month) => month !== entry.legacySourceMonth,
      )
    : state.data.migratedIncomeMonths;
  return saveFinancialSettings({
    incomeEntries: (state.data.incomeEntries ?? []).filter((item) => item.id !== id),
    ...(migratedIncomeMonths === undefined ? {} : { migratedIncomeMonths }),
  });
}

/** Copia el sueldo legado como ingreso titulado una sola vez y conserva income.byMonth. */
export async function migrateLegacyIncome(month: MonthKey): Promise<Result<null>> {
  const writable = requireWritable();
  if (!writable.ok) return writable;
  if (!isValidMonthKey(month)) return { ok: false, error: "El mes no es válido." };
  const migration = createLegacyIncomeMigration(state.data, month, Date.now());
  if (migration === null) {
    return state.data.income.byMonth[month] === undefined
      ? { ok: false, error: "Este mes no tiene un sueldo antiguo para migrar." }
      : { ok: true, value: null };
  }
  return saveFinancialSettings(migration);
}

/**
 * Guarda los ajustes financieros (`finance/settings`) tras comprobar que se puede
 * escribir. Las acciones de cada funcionalidad pasan por aquí.
 */
export async function saveFinancialSettings(
  patch: Partial<
    Pick<
      AppData,
      | "budgets"
      | "goals"
      | "recurring"
      | "wallets"
      | "transfers"
      | "incomeEntries"
      | "migratedIncomeMonths"
      | "categories"
      | "savings"
    >
  >,
): Promise<Result<null>> {
  const writable = requireWritable();
  if (!writable.ok) return writable;
  const settings: Pick<
    AppData,
    | "budgets"
    | "goals"
    | "recurring"
    | "wallets"
    | "transfers"
    | "incomeEntries"
    | "migratedIncomeMonths"
    | "categories"
    | "savings"
  > = {
    budgets: patch.budgets ?? state.data.budgets ?? {},
    goals: patch.goals ?? state.data.goals ?? [],
    recurring: patch.recurring ?? state.data.recurring ?? [],
    wallets: patch.wallets ?? state.data.wallets ?? [],
    transfers: patch.transfers ?? state.data.transfers ?? [],
    incomeEntries: patch.incomeEntries ?? state.data.incomeEntries ?? [],
    migratedIncomeMonths:
      patch.migratedIncomeMonths ?? state.data.migratedIncomeMonths ?? [],
    categories: patch.categories ?? state.data.categories,
    savings: patch.savings ?? state.data.savings,
  };
  const saved = await repository.saveFinanceSettings(writable.value, settings);
  if (saved.ok) publish({ ...state, data: { ...state.data, ...settings } });
  return saved;
}

// ---------- Categorías ----------

/** Añade una categoría con icono y color automáticos. */
export function addCategory(name: string): Promise<Result<null>> {
  const created = createCategory(
    name,
    getCategories(state.data),
    `cat-${crypto.randomUUID()}`,
    Date.now(),
  );
  if (!created.ok) return Promise.resolve(created);
  return saveFinancialSettings({
    categories: [...getCategories(state.data), created.value],
  });
}

/** Cambia el nombre de una categoría; sus movimientos no se modifican. */
export function renameCategory(id: CategoryKey, name: string): Promise<Result<null>> {
  const renamed = renameInList(getCategories(state.data), id, name);
  if (!renamed.ok) return Promise.resolve(renamed);
  return saveFinancialSettings({ categories: renamed.value });
}

/**
 * Borra una categoría. Sus movimientos y gastos fijos pasan a «Otros»: primero se
 * mueven los movimientos y después se guarda la lista. Si algo falla a medias,
 * repetir el borrado termina el trabajo sin duplicar nada.
 */
export async function deleteCategory(
  id: CategoryKey,
): Promise<Result<{ movedExpenses: number; movedRecurring: number }>> {
  const writable = requireWritable();
  if (!writable.ok) return writable;
  const plan = planCategoryDeletion(state.data, id);
  if (!plan.ok) return plan;
  const { categories, expenseIds, recurring, movedRecurring } = plan.value;
  if (expenseIds.length > 0) {
    const moved = await repository.moveExpensesToCategory(
      writable.value,
      expenseIds,
      FALLBACK_CATEGORY,
    );
    if (!moved.ok) return moved;
  }
  const saved = await saveFinancialSettings({ categories, recurring });
  if (!saved.ok) return saved;
  if (state.ui.categoryFilter === id)
    publish({ ...state, ui: { ...state.ui, categoryFilter: "all" } });
  return { ok: true, value: { movedExpenses: expenseIds.length, movedRecurring } };
}

// ---------- Ajustes de pantalla (no se guardan) ----------

export function setSelectedMonth(month: MonthKey): boolean {
  if (!isValidMonthKey(month)) return false;
  publish({ ...state, ui: { ...state.ui, selectedMonth: month } });
  return true;
}

export function setCategoryFilter(filter: CategoryFilter): boolean {
  if (filter !== "all" && !isCategoryKey(filter)) return false;
  publish({ ...state, ui: { ...state.ui, categoryFilter: filter } });
  return true;
}

// ---------- Datos completos (importar copias de seguridad) ----------

/** Deja la nube igual que `next`. El documento debe venir ya validado con parseAppData. */
export async function replaceAllData(next: AppData): Promise<Result<null>> {
  const writable = requireWritable();
  if (!writable.ok) return writable;
  return repository.replaceAppData(writable.value, state.data, next);
}
