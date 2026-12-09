import { Injectable, signal } from "@angular/core";

/** Botón opcional de un aviso, como «Deshacer». */
export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface Toast {
  message: string;
  action?: ToastAction;
}

const TOAST_MS = 3200;
// Con un botón hay que dar tiempo a leer y pulsar.
const TOAST_ACTION_MS = 8000;

/** Mensajes breves de confirmación, anunciados por lectores de pantalla. */
@Injectable({ providedIn: "root" })
export class ToastService {
  readonly current = signal<Toast | null>(null);
  private timer: number | undefined;

  show(message: string, action?: ToastAction): void {
    this.current.set(action === undefined ? { message } : { message, action });
    this.scheduleHide();
  }

  hide(): void {
    window.clearTimeout(this.timer);
    this.current.set(null);
  }

  /** Mientras el ratón o el foco están en un aviso con botón, no desaparece. */
  pause(): void {
    if (this.current()?.action) window.clearTimeout(this.timer);
  }

  resume(): void {
    if (this.current()?.action) this.scheduleHide();
  }

  private scheduleHide(): void {
    window.clearTimeout(this.timer);
    const duration = this.current()?.action ? TOAST_ACTION_MS : TOAST_MS;
    this.timer = window.setTimeout(() => this.hide(), duration);
  }
}
