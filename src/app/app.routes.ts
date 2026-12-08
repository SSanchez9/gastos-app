import type { Routes } from "@angular/router";

/** Destino resaltado en la navegación (barra lateral y barra inferior). */
export type NavTarget = "home" | "movements" | "analysis" | "savings" | "more";

/**
 * Pantallas de la app. Cada una se carga cuando se abre por primera vez
 * (`loadComponent`), así el arranque descarga menos código. `data.nav` indica qué
 * entrada de la navegación queda marcada: las secciones de Más marcan «Más».
 */
export const routes: Routes = [
  { path: "", pathMatch: "full", redirectTo: "home" },
  {
    path: "home",
    title: "Tarro · Inicio",
    data: { nav: "home" },
    loadComponent: () =>
      import("../features/home/home.component").then((m) => m.HomeComponent),
  },
  {
    path: "movements",
    title: "Tarro · Movimientos",
    data: { nav: "movements" },
    loadComponent: () =>
      import("../features/movements/movements.component").then(
        (m) => m.MovementsComponent,
      ),
  },
  {
    path: "analysis",
    title: "Tarro · Análisis",
    data: { nav: "analysis" },
    loadComponent: () =>
      import("../features/analysis/analysis.component").then((m) => m.AnalysisComponent),
  },
  {
    path: "savings",
    title: "Tarro · Ahorro",
    data: { nav: "savings" },
    loadComponent: () =>
      import("../features/savings/savings.component").then((m) => m.SavingsComponent),
  },
  {
    path: "more",
    title: "Tarro · Más",
    data: { nav: "more" },
    loadComponent: () =>
      import("../features/more/more.component").then((m) => m.MoreComponent),
  },
  {
    path: "income",
    title: "Tarro · Ingresos",
    data: { nav: "more" },
    loadComponent: () =>
      import("../features/income/income.component").then((m) => m.IncomeComponent),
  },
  {
    path: "budget",
    title: "Tarro · Presupuesto",
    data: { nav: "more" },
    loadComponent: () =>
      import("../features/budget/budget.component").then((m) => m.BudgetComponent),
  },
  {
    path: "goals",
    title: "Tarro · Metas de ahorro",
    data: { nav: "more" },
    loadComponent: () =>
      import("../features/goals/goals.component").then((m) => m.GoalsComponent),
  },
  {
    path: "recurring",
    title: "Tarro · Gastos fijos",
    data: { nav: "more" },
    loadComponent: () =>
      import("../features/recurring/recurring.component").then(
        (m) => m.RecurringComponent,
      ),
  },
  {
    path: "categories",
    title: "Tarro · Categorías",
    data: { nav: "more" },
    loadComponent: () =>
      import("../features/categories/categories.component").then(
        (m) => m.CategoriesComponent,
      ),
  },
  {
    path: "wallets",
    title: "Tarro · Carteras",
    data: { nav: "more" },
    loadComponent: () =>
      import("../features/wallets/wallets.component").then((m) => m.WalletsComponent),
  },
  {
    path: "backups",
    title: "Tarro · Copias de seguridad",
    data: { nav: "more" },
    loadComponent: () =>
      import("../features/backup/backup.component").then((m) => m.BackupComponent),
  },
  { path: "**", redirectTo: "home" },
];
