import { Directive, ElementRef, inject } from "@angular/core";

/**
 * Cierra un `<dialog>` al tocar fuera de su contenido (en el fondo oscurecido):
 * `<dialog appBackdropClose>`. Con teclado se cierra con Escape, que el elemento
 * `<dialog>` ya trae de serie.
 */
@Directive({
  selector: "dialog[appBackdropClose]",
  host: { "(click)": "onClick($event)" },
})
export class BackdropCloseDirective {
  private readonly dialog: HTMLDialogElement = inject(ElementRef).nativeElement;

  protected onClick(event: MouseEvent): void {
    if (event.target === this.dialog) this.dialog.close();
  }
}
