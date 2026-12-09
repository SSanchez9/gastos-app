import type { ElementRef } from "@angular/core";
import {
  ApplicationRef,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  isDevMode,
  signal,
  untracked,
  viewChild,
} from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import type { ActivatedRoute } from "@angular/router";
import {
  NavigationEnd,
  NavigationStart,
  Router,
  RouterLink,
  RouterOutlet,
} from "@angular/router";
import { filter, map } from "rxjs";
import { SessionService } from "../core/session.service";
import { StoreService } from "../core/store.service";
import { ExpenseDialogComponent } from "../features/movements/expense-dialog.component";
import { ExpenseDialogService } from "../features/movements/expense-dialog.service";
import type { ExpenseLink } from "../features/movements/expense-link";
import { RecurringService } from "../features/recurring/recurring.service";
import { formatDate, getTodayIso, shiftMonth } from "../shared/format";
import { IconComponent } from "../shared/icon.component";
import { LoginComponent } from "../shared/login.component";
import { PwaService } from "../shared/pwa.service";
import { installRowMenus } from "../shared/row-menus";
import { SyncBannerComponent } from "../shared/sync-banner.component";
import { ToastComponent } from "../shared/toast.component";
import type { NavTarget } from "./app.routes";
import { PENDING_EXPENSE_LINK } from "./expense-link.token";

interface NavLink {
  target: NavTarget;
  icon: string;
  label: string;
}

declare global {
  interface Window {
    gastos?: StoreService;
  }
}

/**
 * Carcasa de la app: acceso con Google, navegación, cabecera con el mes, aviso de
 * sincronización, pantallas (router-outlet), diálogo de movimientos y avisos.
 * Equivale al antiguo main.ts: arranca la sesión y la sincronización.
 */
@Component({
  selector: "app-root",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterOutlet,
    RouterLink,
    IconComponent,
    LoginComponent,
    SyncBannerComponent,
    ExpenseDialogComponent,
    ToastComponent,
  ],
  templateUrl: "./app.component.html",
})
export class AppComponent {
  protected readonly store = inject(StoreService);
  protected readonly sessions = inject(SessionService);
  protected readonly pwa = inject(PwaService);
  private readonly expenseDialog = inject(ExpenseDialogService);
  private readonly recurringService = inject(RecurringService);
  private readonly router = inject(Router);
  private readonly appRef = inject(ApplicationRef);

  private readonly main = viewChild<ElementRef<HTMLElement>>("main");

  protected readonly desktopLinks: readonly NavLink[] = [
    { target: "home", icon: "home", label: "Inicio" },
    { target: "movements", icon: "list", label: "Movimientos" },
    { target: "analysis", icon: "chart", label: "Análisis" },
    { target: "savings", icon: "jar", label: "Ahorro" },
    { target: "more", icon: "more", label: "Más" },
  ];
  /** Barra inferior del móvil: Análisis se abre desde Más; «add» es el botón central. */
  protected readonly mobileLinks: readonly (NavLink | { target: "add" })[] = [
    { target: "home", icon: "home", label: "Inicio" },
    { target: "movements", icon: "list", label: "Movimientos" },
    { target: "add" },
    { target: "savings", icon: "jar", label: "Ahorro" },
    { target: "more", icon: "more", label: "Más" },
  ];

  protected readonly amountsHidden = signal(false);
  protected readonly today = getTodayIso();
  protected readonly todayLabel = `Hoy es ${formatDate(this.today)}`;
  protected readonly userLabel = computed(() => {
    const user = this.sessions.session().user;
    return user?.email ?? user?.displayName ?? "";
  });

  /** Pantalla abierta según la ruta (`data.nav` en app.routes.ts). */
  private readonly nav = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => this.currentNav()),
    ),
    { initialValue: "home" as NavTarget },
  );
  /** En el móvil, Análisis se abre desde Más. */
  protected readonly desktopNav = this.nav;
  protected readonly mobileNav = computed(() =>
    this.nav() === "analysis" ? "more" : this.nav(),
  );

  constructor() {
    const destroyRef = inject(DestroyRef);
    const pendingLink = inject(PENDING_EXPENSE_LINK);

    // Solo en desarrollo: permite probar el estado desde la consola del navegador.
    if (isDevMode()) window.gastos = this.store;

    // Ocultar importes: la clase va en <body> (ver `.amounts-hidden` en base.css).
    effect(() => document.body.classList.toggle("amounts-hidden", this.amountsHidden()));

    destroyRef.onDestroy(installRowMenus(document));

    // Cambiar de pantalla cierra el diálogo de movimientos (sin guardar).
    const navigation = this.router.events
      .pipe(filter((event) => event instanceof NavigationStart))
      .subscribe(() => this.expenseDialog.close());
    destroyRef.onDestroy(() => navigation.unsubscribe());

    // Al iniciar sesión se empieza a escuchar la nube; al cerrarla, se borra de memoria.
    effect(() => {
      const session = this.sessions.session();
      untracked(() => {
        if (session.status === "signed-in" && session.user !== null) {
          this.store.startSync(session.user.uid);
        } else if (session.status === "signed-out") {
          this.store.stopSync();
          this.expenseDialog.cancelEditingIfAny();
        }
      });
    });
    this.sessions.watch();

    // Enlace para añadir un gasto (p. ej. desde Atajos del iPhone): se abre una sola
    // vez, cuando los datos ya están cargados.
    let link: ExpenseLink | null = pendingLink;
    effect(() => {
      if (link === null || !this.store.ready()) return;
      const opening = link;
      link = null;
      untracked(() => this.expenseDialog.openFromLink(opening));
    });

    // Registra los gastos fijos que ya tocan al tener datos, conexión o cambiar de mes.
    let lastTrigger = "";
    effect(() => {
      const sync = this.store.sync();
      const month = this.store.month();
      const trigger = `${sync.status}|${sync.online}|${month}`;
      if (sync.status !== "ready" || !sync.online || trigger === lastTrigger) return;
      lastTrigger = trigger;
      untracked(() => this.recurringService.registerDueRecurringExpenses());
    });
  }

  private currentNav(): NavTarget {
    let route: ActivatedRoute = this.router.routerState.root;
    while (route.firstChild) route = route.firstChild;
    const nav: unknown = route.snapshot.data["nav"];
    return nav === "movements" ||
      nav === "analysis" ||
      nav === "savings" ||
      nav === "more"
      ? nav
      : "home";
  }

  // ---------- Eventos de la plantilla ----------

  protected openNewExpense(event: Event): void {
    event.preventDefault();
    this.expenseDialog.openNew();
  }

  /** «Saltar al contenido» sin cambiar la ruta (la almohadilla la usa el router). */
  protected skipToContent(event: Event): void {
    event.preventDefault();
    this.main()?.nativeElement.focus();
  }

  protected toggleAmounts(): void {
    this.amountsHidden.update((hidden) => !hidden);
  }

  protected onMonthInput(value: string): void {
    // Si el valor no es válido (campo vacío), se vuelve a pintar el mes actual.
    if (!this.store.setSelectedMonth(value)) this.resetMonthInput();
  }

  protected changeMonth(delta: number): void {
    const next = shiftMonth(this.store.month(), delta);
    const change = (): void => {
      this.store.setSelectedMonth(next);
      // Pinta ya el mes nuevo para que la transición capture la pantalla final.
      this.appRef.tick();
    };
    // El contenido se desliza hacia el mes elegido (screens.css, «Cambio de mes»).
    // Sin View Transitions o con animaciones reducidas, cambia sin más.
    if (
      "startViewTransition" in document &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      document.documentElement.dataset["monthDir"] = delta > 0 ? "next" : "prev";
      document.startViewTransition(change);
    } else {
      change();
    }
  }

  private readonly monthInput = viewChild<ElementRef<HTMLInputElement>>("monthInput");

  private resetMonthInput(): void {
    const input = this.monthInput()?.nativeElement;
    if (input) input.value = this.store.month();
  }

  protected async signOut(): Promise<void> {
    const result = await this.sessions.signOut();
    if (!result.ok) window.alert(result.error);
  }
}
