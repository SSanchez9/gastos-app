import { ChangeDetectionStrategy, Component, input } from "@angular/core";

/**
 * Icono del sprite de index.html: `<svg appIcon="plus" class="icon"></svg>`.
 * Es un componente con selector de atributo para que el DOM siga siendo un único
 * `<svg>`, igual que antes (sin elementos envolventes que rompan los estilos).
 */
@Component({
  selector: "svg[appIcon]",
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { "aria-hidden": "true", focusable: "false" },
  template: `<svg:use [attr.href]="'#i-' + appIcon()" />`,
})
export class IconComponent {
  readonly appIcon = input.required<string>();
}
