import { bootstrapApplication } from "@angular/platform-browser";
import { AppComponent } from "./app/app.component";
import { appConfig } from "./app/app.config";
import { PENDING_EXPENSE_LINK } from "./app/expense-link.token";
import {
  parseExpenseLink,
  stripExpenseLinkParams,
} from "./features/movements/expense-link";

// ?nuevo=1&importe=12,50&comercio=Mercadona abre «Añadir movimiento» ya relleno.
// Se quita de la URL antes de arrancar, para que no vuelva a abrirse al recargar y
// para que los iconos del sprite (`<use href="#i-…">`) se resuelvan contra la misma
// página que indica <base href>.
const pendingExpenseLink = parseExpenseLink(window.location.search);
const searchWithoutLink = stripExpenseLinkParams(window.location.search);
if (searchWithoutLink !== window.location.search) {
  const { pathname, hash } = window.location;
  history.replaceState(history.state, "", `${pathname}${searchWithoutLink}${hash}`);
}

bootstrapApplication(AppComponent, {
  providers: [
    ...appConfig.providers,
    { provide: PENDING_EXPENSE_LINK, useValue: pendingExpenseLink },
  ],
}).catch((error: unknown) => console.error(error));
