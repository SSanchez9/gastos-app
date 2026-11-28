// Utilidades de formulario compartidas por las pantallas.

/** Muestra un error bajo un formulario (un <p> con ese id). */
export function showPlannerError(id: string, message: string): void {
  const target = document.getElementById(id);
  if (target instanceof HTMLParagraphElement) {
    target.textContent = message;
    target.hidden = false;
  }
}

/** Oculta el error de un formulario. */
export function clearPlannerError(id: string): void {
  const target = document.getElementById(id);
  if (target instanceof HTMLParagraphElement) {
    target.textContent = "";
    target.hidden = true;
  }
}

/** Campo <input> por id, o null si no existe. */
export function input(id: string): HTMLInputElement | null {
  const element = document.getElementById(id);
  return element instanceof HTMLInputElement ? element : null;
}

/** Formulario por id, o null si no existe. */
export function form(id: string): HTMLFormElement | null {
  const element = document.getElementById(id);
  return element instanceof HTMLFormElement ? element : null;
}
