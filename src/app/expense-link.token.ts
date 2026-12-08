import { InjectionToken } from "@angular/core";
import type { ExpenseLink } from "../features/movements/expense-link";

/**
 * Enlace «?nuevo=1&importe=12,50&comercio=Mercadona» con el que se abrió la app, o
 * null. main.ts lo lee y lo quita de la URL antes de arrancar Angular; la carcasa
 * abre con él el diálogo de movimientos cuando los datos están cargados.
 */
export const PENDING_EXPENSE_LINK = new InjectionToken<ExpenseLink | null>(
  "PENDING_EXPENSE_LINK",
);
