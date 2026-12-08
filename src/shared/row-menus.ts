/**
 * Menús «⋯» de las filas (`<details class="row-menu">`): solo uno abierto a la vez; se
 * cierran al pulsar fuera o con Escape. Devuelve la función para quitar las escuchas.
 */
export function installRowMenus(doc: Document): () => void {
  const onToggle = (event: Event): void => {
    const menu = event.target;
    if (!(menu instanceof HTMLDetailsElement) || !menu.open || !menu.matches(".row-menu"))
      return;
    doc.querySelectorAll<HTMLDetailsElement>(".row-menu[open]").forEach((other) => {
      if (other !== menu) other.open = false;
    });
  };
  const onClick = (event: MouseEvent): void => {
    const target = event.target;
    if (!(target instanceof Node)) return;
    doc.querySelectorAll<HTMLDetailsElement>(".row-menu[open]").forEach((menu) => {
      if (!menu.contains(target)) menu.open = false;
    });
  };
  const onKeydown = (event: KeyboardEvent): void => {
    if (event.key !== "Escape") return;
    const open = doc.querySelector<HTMLDetailsElement>(".row-menu[open]");
    if (!open) return;
    open.open = false;
    open.querySelector("summary")?.focus();
  };
  // «toggle» no burbujea: se escucha en la fase de captura.
  doc.addEventListener("toggle", onToggle, true);
  doc.addEventListener("click", onClick);
  doc.addEventListener("keydown", onKeydown);
  return () => {
    doc.removeEventListener("toggle", onToggle, true);
    doc.removeEventListener("click", onClick);
    doc.removeEventListener("keydown", onKeydown);
  };
}

/** Cierra el menú «⋯» que contiene el botón pulsado. */
export function closeRowMenu(event: Event): void {
  if (event.target instanceof Element)
    event.target.closest("details")?.removeAttribute("open");
}
