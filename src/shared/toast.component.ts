import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import { ToastService } from "./toast.service";
import type { ToastAction } from "./toast.service";

/** Aviso flotante: `<p appToast></p>` (un único elemento, como antes). */
@Component({
  selector: "p[appToast]",
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: "toast",
    id: "app-toast",
    role: "status",
    "aria-live": "polite",
    "[hidden]": "toasts.current() === null",
    "(pointerenter)": "toasts.pause()",
    "(focusin)": "toasts.pause()",
    "(pointerleave)": "toasts.resume()",
    "(focusout)": "toasts.resume()",
  },
  template: `
    @if (toasts.current(); as toast) {
      <span class="toast__text">{{ toast.message }}</span>
      @if (toast.action; as action) {
        <button class="toast__action" type="button" (click)="run(action)">
          {{ action.label }}
        </button>
      }
    }
  `,
})
export class ToastComponent {
  protected readonly toasts = inject(ToastService);

  protected run(action: ToastAction): void {
    this.toasts.hide();
    action.onClick();
  }
}
