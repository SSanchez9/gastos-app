import { Directive, ElementRef, afterRenderEffect, inject, input } from "@angular/core";
import { formatMoney } from "./format";

/** Última cifra pintada de cada tarjeta, para contar desde ella al volver. */
const lastCents = new Map<string, number>();
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

function paint(target: HTMLElement, text: string): void {
  const decimalIndex = text.lastIndexOf(",");
  if (decimalIndex < 0) {
    target.textContent = text;
    return;
  }
  const whole = document.createElement("span");
  whole.textContent = text.slice(0, decimalIndex);
  const decimals = document.createElement("span");
  decimals.className = "hero__decimals";
  decimals.textContent = text.slice(decimalIndex);
  target.replaceChildren(whole, decimals);
}

/**
 * Cifra grande de una tarjeta violeta, con los decimales más pequeños:
 * `<p class="hero__amount" [appHeroAmount]="cents" heroKey="home"></p>`.
 *
 * Cuando cambia (al abrir la app o al cambiar de mes) cuenta desde la cifra anterior
 * hasta la nueva: el tarro «se llena». `heroKey` recuerda la cifra entre visitas a la
 * pantalla, así que volver a Inicio no repite la cuenta desde cero. Sin animaciones
 * del sistema, sale directa.
 */
@Directive({ selector: "[appHeroAmount]" })
export class HeroAmountDirective {
  readonly appHeroAmount = input.required<number | null>();
  readonly heroKey = input.required<string>();

  private readonly element: HTMLElement = inject(ElementRef).nativeElement;
  private frame = 0;

  constructor() {
    afterRenderEffect({
      write: (onCleanup) => {
        const cents = this.appHeroAmount();
        const key = this.heroKey();
        onCleanup(() => window.cancelAnimationFrame(this.frame));
        if (cents === null) {
          lastCents.delete(key);
          paint(this.element, "—");
          return;
        }
        const from = lastCents.get(key) ?? 0;
        lastCents.set(key, cents);
        if (
          from === cents ||
          reducedMotion.matches ||
          this.element.offsetParent === null
        ) {
          paint(this.element, formatMoney(cents));
          return;
        }
        const duration =
          parseFloat(
            getComputedStyle(document.documentElement).getPropertyValue("--dur-count"),
          ) || 650;
        const start = performance.now();
        const step = (now: number): void => {
          const progress = Math.min(1, (now - start) / duration);
          // Frena al final, como el líquido que se asienta.
          const eased = 1 - (1 - progress) ** 4;
          paint(this.element, formatMoney(Math.round(from + (cents - from) * eased)));
          if (progress < 1) this.frame = window.requestAnimationFrame(step);
        };
        this.frame = window.requestAnimationFrame(step);
      },
    });
  }
}
