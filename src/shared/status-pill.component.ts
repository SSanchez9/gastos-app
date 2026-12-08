import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { IconComponent } from "./icon.component";

export type StatusKind = "ok" | "paused" | "pending" | "soon";

/** Etiqueta de estado de metas y gastos fijos (el ✓ acompaña al color). */
@Component({
  selector: "span[appStatusPill]",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent],
  host: { class: "status-pill", "[class]": "'status-pill--' + appStatusPill()" },
  template: `
    @if (appStatusPill() === "ok") {
      <svg class="icon icon--sm" appIcon="check"></svg>
    }
    <span>{{ text() }}</span>
  `,
})
export class StatusPillComponent {
  readonly appStatusPill = input.required<StatusKind>();
  readonly text = input.required<string>();
}
