import { Injectable } from "@angular/core";
import type { Expense } from "../../core/types";
import type { ExpenseLink } from "./expense-link";

/** Lo que el diálogo de movimientos ofrece al resto de la app. */
export interface ExpenseDialogHandle {
  openNew(): void;
  openEdit(expense: Expense): void;
  openFromLink(link: ExpenseLink): void;
  close(): void;
  onExpenseDeleted(id: string): void;
  cancelEditingIfAny(): void;
}

/**
 * Abre el diálogo «Añadir movimiento» desde cualquier pantalla. El componente del
 * diálogo vive en la carcasa de la app y se registra aquí al crearse.
 */
@Injectable({ providedIn: "root" })
export class ExpenseDialogService {
  private dialog: ExpenseDialogHandle | null = null;

  register(dialog: ExpenseDialogHandle): () => void {
    this.dialog = dialog;
    return () => {
      if (this.dialog === dialog) this.dialog = null;
    };
  }

  /** Abre el diálogo vacío para añadir un movimiento nuevo. */
  openNew(): void {
    this.dialog?.openNew();
  }

  /** Abre el diálogo con un movimiento cargado para editarlo. */
  openEdit(expense: Expense): void {
    this.dialog?.openEdit(expense);
  }

  /** Abre el formulario completo con los datos de un enlace. No guarda nada. */
  openFromLink(link: ExpenseLink): void {
    this.dialog?.openFromLink(link);
  }

  /** Cierra el diálogo (sin guardar) si está abierto. */
  close(): void {
    this.dialog?.close();
  }

  /** Si se estaba editando ese movimiento, se cancela la edición. */
  onExpenseDeleted(id: string): void {
    this.dialog?.onExpenseDeleted(id);
  }

  /** Cancela la edición en curso, si la hay (al importar datos o cerrar sesión). */
  cancelEditingIfAny(): void {
    this.dialog?.cancelEditingIfAny();
  }
}
