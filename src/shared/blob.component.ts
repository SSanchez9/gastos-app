import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from "@angular/core";
import { StoreService } from "../core/store.service";
import type { CategoryKey } from "../core/types";
import { IconComponent } from "./icon.component";
import { categoryTone } from "./ui";
import type { Tone } from "./ui";

/** Círculo de color con un icono: `<span appBlob icon="jar" tone="mint"></span>`. */
@Component({
  selector: "span[appBlob]",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent],
  host: { class: "blob", "[class]": "'blob--' + tone()", "aria-hidden": "true" },
  template: `<svg class="icon" [appIcon]="icon()"></svg>`,
})
export class BlobComponent {
  readonly icon = input.required<string>();
  readonly tone = input.required<Tone>();
}

/** Icono de una categoría con su tono: `<span [appCategoryBlob]="expense.category">`. */
@Component({
  selector: "span[appCategoryBlob]",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent],
  host: { class: "blob", "[class]": "'blob--' + tone()", "aria-hidden": "true" },
  template: `<svg class="icon" [appIcon]="info().icon"></svg>`,
})
export class CategoryBlobComponent {
  private readonly store = inject(StoreService);
  readonly appCategoryBlob = input.required<CategoryKey>();
  protected readonly info = computed(() => this.store.category(this.appCategoryBlob()));
  protected readonly tone = computed(() => categoryTone(this.info()));
}
