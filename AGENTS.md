# Tarro (antes Gastos App / Boti)

Aplicación web responsive e instalable (PWA) para registrar gastos, ingresos, presupuestos, ahorro acumulado, metas de ahorro y gastos fijos. Usa Firebase Authentication para iniciar sesión con Google y Cloud Firestore para sincronizar los datos de cada usuario. Se publica en GitHub Pages bajo `/gastos-app/`.

Idioma de la interfaz y de los textos de usuario: español (España). Importes con formato `1.717,27 €`.

## Stack y comandos

- Angular 22 (componentes standalone, sin zone.js, signals y control de flujo `@if`/`@for`), HTML semántico, CSS moderno y TypeScript en modo estricto (`strictTemplates`). Compila `@angular/build` (`angular.json`).
- No añadas más dependencias sin pedirlo antes (ni librerías de componentes como Angular Material: los estilos son propios).
- Firebase Authentication y Cloud Firestore para sesión y persistencia principal.
- PWA con `@angular/service-worker`: el service worker se configura en `ngsw-config.json` y el manifiesto está en `public/manifest.webmanifest`.
- Fuente Rubik alojada en `src/assets/fonts/` (licencia OFL); no se cargan fuentes de terceros.
- Tests con `ng test` (builder `@angular/build:unit-test`, que usa Vitest, `jsdom` y `TestBed`), ESLint con angular-eslint (también reglas de accesibilidad en plantillas) y Prettier para calidad de código.

Comandos habituales:

- `npm run dev`: servidor local (`ng serve`).
- `npm run build`: compilación de producción (`ng build`, con comprobación de tipos de las plantillas).
- `npm run typecheck`: `tsc --noEmit` sobre el código y los tests.
- `npm run lint`: reglas de ESLint.
- `npm run format:check`: comprueba el formato.
- `npm test`: ejecuta los tests con `ng test --watch=false` (desde `C:\` en mayúscula en Windows). `npm run test:watch` los repite al guardar.
- `npm run check`: ejecuta tipos, compilación, lint, formato y tests.

## Arquitectura y persistencia

- `src/core/types.ts` es la fuente común de los tipos del modelo de datos.
- Todo lo que tiene estado o habla con Firebase es un servicio inyectable (`@Injectable({ providedIn: "root" })`) y se pide con `inject()`. La lógica sin estado (cálculos, validación, formato, mappers, copias…) sigue en funciones puras.
- `src/core/store.service.ts` (`StoreService`) es el almacén: guarda el estado en un signal y lo expone como signals de solo lectura (`state`, `data`, `sync`, `month`, `categoryFilter`, `ready`, `categories`), valida cuándo se puede escribir (`requireWritable`), guarda los ajustes (`saveFinancialSettings`) y coordina la sincronización. Solo él cambia el estado (`publish` es privado).
- El acceso a Firestore se implementa en `src/firebase/repository.service.ts` (`RepositoryService`). Mantén fuera de los componentes las lecturas y escrituras directas de Firestore.
- `src/firebase/firebase.providers.ts` define los tokens `FIREBASE_APP`, `FIREBASE_AUTH` y `FIRESTORE`: cada instancia se crea la primera vez que se pide, y en los tests se sustituye con `{ provide: FIRESTORE, useValue: … }`.
- `src/firebase/paths.ts` define las rutas de Firestore; `mappers.ts` convierte y valida documentos; `diff.ts` calcula cambios para importar copias.
- Los movimientos y los ingresos mensuales se guardan bajo `users/{uid}/expenses` y `users/{uid}/monthlyIncomes`. Los presupuestos, metas, gastos fijos, carteras, traspasos, categorías y ahorro se guardan en `users/{uid}/finance/settings`.
- `src/firebase/auth.service.ts` (`AuthService`) gestiona el acceso con Google; `src/core/session.service.ts` (`SessionService`) representa la sesión en la aplicación como signal.
- `src/firebase/config.ts` contiene la configuración cliente de Firebase. La clave web de Firebase no sustituye las reglas de seguridad: los datos deben protegerse en Firestore Rules y limitarse al usuario autenticado correspondiente.
- El inicio de sesión abre Google mediante popup. `SessionService.watch()` escucha `watchAuthState`; cuando hay usuario, `app.component.ts` inicia `store.startSync(uid)` desde un `effect`. Al cerrar sesión se detienen las escuchas y se limpia el estado en memoria.
- `store.startSync` espera las tres suscripciones de `RepositoryService` (gastos, ingresos mensuales y ajustes financieros) antes de marcar los datos como listos. Los cambios remotos llegan a `StoreService` y los signals vuelven a pintar solo lo que cambia.
- Las escrituras pasan por el servicio de cada funcionalidad (`src/features/<nombre>/<nombre>.service.ts`: `IncomeService`, `MovementsService`…), que comprueba sesión, carga completa y conexión con `store.requireWritable()` y guarda con `store.saveFinancialSettings()` (para `finance/settings`) o con `RepositoryService`. Los componentes nunca usan `RepositoryService` directamente. Presenta errores de Firebase traducidos y permite reintentar la carga.
- Categorías: cada persona tiene su lista en el campo opcional `categories` de `finance/settings`. Las de siempre conservan su clave (`supermercado`, `otros`…) y las creadas usan `cat-<id>`. Si falta la lista (datos y copias anteriores), `src/core/categories.ts` la calcula sin escribir nada: Social, Otros, Casa y Personal más las de siempre que ya se hayan usado. Al borrar una categoría, sus movimientos y gastos fijos pasan a «Otros» tras avisar a la persona; «Otros» solo se puede borrar sin movimientos y se vuelve a crear si hace falta. Icono y color se asignan solos.
- Ahorro: el campo opcional `savings` de `finance/settings` guarda el ahorro base (lo que se tenía al empezar `baseMonth`) y los ajustes (dinero que entra o sale del ahorro sin pasar por ingresos ni gastos). `src/features/savings/savings.ts` calcula el total hasta el mes elegido: base + (ingresos − gastos) de cada mes desde la base + ajustes. Los meses sin sueldo no suman y se avisan; lo que sobra en el mes en curso (el último con sueldo apuntado) no se suma hasta que se apunta el sueldo siguiente, aunque sus ajustes sí cuentan; los ajustes anteriores a la base no cuentan. Sin `savings`, la pantalla pide el ahorro base.
- La aplicación requiere conexión para escribir. No presupongas persistencia offline en disco: el cliente de Firestore usa memoria.
- PWA: el service worker solo guarda la «carcasa» de cada versión (HTML, JS, CSS, fuente e iconos) para abrir la app sin conexión. No añadas reglas que guarden en caché peticiones a Firebase, Google Auth o Firestore. Sin datos cargados, `sync-banner.component.ts` muestra un aviso en lugar de estados vacíos.
- El service worker (`ngsw-worker.js`) se registra con `provideServiceWorker` en `app/app.config.ts`, solo en producción. Una versión nueva no se activa sola: `shared/pwa.service.ts` escucha `SwUpdate` y se muestra la barra «Hay una versión nueva» (`#update-bar`). La tarjeta «Instalar Tarro» (`#install-card`, en `features/more/more.component.html`) usa `beforeinstallprompt` y, en iPhone, explica cómo añadirla desde Safari.
- `public/sw.js` es un service worker que se borra a sí mismo: sustituye al de Workbox de la versión con Vite en los móviles que ya tenían la app instalada, limpia sus cachés y se da de baja. No lo borres mientras pueda quedar alguien con la versión antigua.
- Los iconos de la app están en `public/` y se generan a partir de `favicon.svg` (con esquinas) e `icon-maskable.svg` (fondo completo). Si cambias el icono, regenera todos los PNG con los mismos nombres.
- El acceso con Google usa popup a propósito: la app y `authDomain` están en dominios distintos, y la redirección falla en navegadores que aíslan el almacenamiento de terceros.
- `src/core/storage.ts` solo lee datos heredados de `localStorage` para ofrecer su importación a Firestore. No añadas ahí una segunda fuente de persistencia para datos nuevos.
- Las copias JSON y CSV se gestionan en `src/features/backup/` (`backup.component.ts` e `io.ts`). Los archivos importados y los documentos recibidos de Firestore deben validarse antes de incorporarlos al estado.
- Los campos financieros añadidos de forma compatible pueden ser opcionales en copias antiguas. Si un cambio rompe el formato existente, aumenta la versión del esquema y añade una migración explícita; no descartes datos antiguos silenciosamente.
- No subas secretos ni claves privadas al repositorio.

## Protección de la base de datos existente

La base de datos de producción (Firestore, `users/{uid}/...`) contiene datos reales y no se puede perder ni corromper.

- Todo cambio debe ser compatible hacia atrás: los documentos que ya existen deben seguir leyéndose sin errores.
- Prohibido renombrar, mover o eliminar colecciones, documentos o campos existentes.
- Prohibido cambiar el tipo o el significado de un campo existente (por ejemplo, los importes siguen siendo céntimos enteros).
- Solo se pueden AÑADIR campos nuevos, y deben ser opcionales con un valor por defecto seguro en el mapper. Si falta un campo nuevo en un documento antiguo, la app funciona igual.
- Si algo exige un cambio incompatible, no lo hagas: describe el problema, propón una migración explícita y espera mi confirmación.
- Ninguna migración se ejecuta sola al arrancar la app sobre datos reales sin que yo lo apruebe. Si hay migración, debe ser idempotente (se puede repetir sin duplicar ni perder nada), no destructiva (no borra el dato antiguo) y estar cubierta por tests.
- No escribas datos de prueba, ejemplo o semilla en la base de datos real. Los tests y las maquetas usan datos ficticios en memoria.
- No ejecutes comandos que modifiquen Firebase (`firebase deploy`, importaciones, borrados). Solo código local.
- Las copias de seguridad JSON/CSV antiguas deben seguir importándose.

## Reglas de implementación

- No uses `any`. Trata datos externos como `unknown` y valida su forma antes de usarlos.
- Todo cambio al modelo debe reflejarse en `types.ts`, en los validadores y mappers afectados, en la persistencia y en la importación/exportación de copias.
- Guarda importes como enteros en céntimos. Convierte a euros solo al mostrar o leer valores de formularios.
- El sueldo es variable y se guarda por mes en `income.byMonth`; no hay un sueldo por defecto. Si falta el sueldo de un mes, el ahorro de ese mes es `null` y la interfaz muestra "—" o un estado vacío claro. Nunca se asume un valor.
- Mantén `calc.ts` y `format.ts` como módulos puros, sin acceso al DOM ni a Firebase. El formateo de importes, fechas y porcentajes solo ocurre en `format.ts`.
- Conserva `StoreService` como única vía para cambiar el estado y el servicio de cada funcionalidad como vía para escribir. La interfaz debe reflejar los cambios recibidos por la suscripción de Firestore.
- No permitas escrituras antes de que termine la carga inicial, sin sesión o sin conexión; presenta errores de sincronización con una acción clara para recuperarse.
- Carteras: la app ya no las muestra, ni las crea ni las asigna. Lo guardado (`wallets`, `transfers` y `walletId`) se sigue leyendo, validando y conservando en Firestore y en las copias; no lo borres.
- Al combinar copias, conserva los datos actuales ante conflictos según las reglas de `io.ts`; al reemplazar, informa qué datos se eliminarán.
- No inventes datos, funciones ni cifras en la interfaz real (ni rentabilidades, ni cuentas, ni textos de relleno).

## Secciones de la aplicación

`src/index.html` tiene la cabecera, el script del tema y el sprite de iconos; el resto lo pinta Angular dentro de `<app-root>`. `app.component.html` es la carcasa (acceso, navegación, cabecera con el mes, aviso de sincronización, diálogo de movimiento, barra de actualización y aviso emergente) y cada pantalla es un componente de `src/features/` cargado por el router (`app/app.routes.ts`, con `withHashLocation()`: las direcciones son `#/movements`, `#/savings`…). Cada ruta lleva su `title` y en `data.nav` la entrada de navegación que se marca. Los componentes usan selector de atributo (`section[appHome]`, `dialog[appExpenseDialog]`…) para no añadir elementos envolventes: así el DOM y los estilos son los mismos que antes. Mantén consistentes los destinos de navegación, los títulos accesibles y los identificadores usados por el código.

- Acceso con Google, visible cuando no hay una sesión activa.
- Navegación lateral en escritorio (Inicio, Movimientos, Análisis, Ahorro y Más) y barra inferior en móvil (Inicio, Movimientos, Ahorro y Más; Análisis se abre desde Más), con una acción destacada para añadir.
- Cabecera: selector de mes con flechas y botón para ocultar importes.
- Inicio: ahorro del mes con ingresos y gastado, presupuesto, próximo gasto fijo y meta, reparto del ingreso por categoría y últimos movimientos agrupados por día.
- Análisis: reparto del sueldo por categoría, ahorro de los últimos seis meses y desglose por categoría.
- Ahorro: total ahorrado hasta el mes elegido, cómo ha crecido, lo que sobra cada mes (con aviso de meses sin sueldo), desglose «De dónde sale», metas y ajustes. Ventanas para el ahorro base y para añadir, editar o borrar ajustes.
- Movimientos: lista del mes agrupada por día, filtro por categoría y botones de editar y eliminar en cada fila.
- Añadir movimiento (diálogo): se abre en la entrada rápida («12 café ayer»), con vista previa; «ingreso», «nómina» o un «+» delante la convierten en ingreso. «Añadir gasto o ingreso completo» pasa lo escrito al formulario, con selector Gasto / Ingreso. El formulario mide lo mismo en los dos tipos. El ingreso solo pide título, importe y fecha, y se guarda con `IncomeService`. Sin importe, la casilla sale con borde discontinuo, un lápiz y la cifra apagada. Aquí solo se editan gastos; los ingresos se editan en su pantalla. Todo debe caber sin desplazar en un móvil de 390 × 664 px con 12 categorías.
- Más: análisis (solo en móvil), ingresos, gastos fijos, categorías, metas, presupuestos, copias de seguridad JSON y CSV, cuenta, apariencia (modo claro u oscuro) e instalación de la app.
- El mes seleccionado determina el resumen, los movimientos, los ingresos, el presupuesto y los análisis mensuales; las metas de ahorro no dependen del mes. Los formularios deben conservar el contexto necesario al añadir varios movimientos.

## Flujo de trabajo para cambios

- Nombres en cada funcionalidad (`src/features/<nombre>/`): `<nombre>.ts` para la lógica pura (sin DOM ni Firebase), `<nombre>.service.ts` para las escrituras (servicio inyectable que valida y guarda mediante `StoreService`) y `<nombre>.component.ts` + `<nombre>.component.html` para la pantalla (standalone, `ChangeDetectionStrategy.OnPush`, estado local con `signal`/`computed`, formularios con Reactive Forms). Los demás servicios también van en `*.service.ts`, las directivas en `*.directive.ts` y los pipes en `format.pipes.ts`. Las piezas puras de `core/` y `shared/` van sin sufijo. `core/` y `shared/` no importan nada de `features/`. Una funcionalidad puede usar la lógica pura de otra (`../recurring/recurring`), pero no sus componentes; sí puede inyectar su servicio (como hace la carcasa con `RecurringService`), y para abrir el diálogo de movimiento desde otra pantalla se usa `ExpenseDialogService`.
- Los formularios que dependían de la validación del navegador (`required`, `min`…) llevan `ngNativeValidate`. Los servicios repiten siempre la validación completa.

- Antes de modificar, revisa el módulo responsable y sus consumidores; evita duplicar persistencia o lógica de renderizado.
- Para una función de datos, sigue el recorrido completo: tipos, validación, acción de estado, repositorio/mappers, sincronización, UI y copias de seguridad. Actualiza la versión o migración si cambia el formato de forma incompatible.
- Para una sección o interacción, conserva los IDs enlazados desde TypeScript, los atributos accesibles y los destinos de navegación en móvil y escritorio.
- Añade o adapta pruebas (Vitest con `ng test`) para cambios de lógica y datos. Las funciones puras se prueban directamente; los servicios, con `TestBed.configureTestingModule({ providers: [...] })` y dependencias falsas (`{ provide: StoreService, useValue: … }`), sin `vi.mock` de módulos propios. Antes de entregar, ejecuta `npm run build`; ejecuta también lint, formato y tests cuando el cambio afecte esas áreas.
- No edites credenciales ni reglas de Firebase (`firestore.rules`) por suposición. Si propones un cambio de reglas, muéstralo aparte y explica el motivo. Mantén la autorización por usuario en el backend.
- No modifiques los tests existentes para que pasen. Si un test debe cambiar, explícalo y pide confirmación.
- Antes de una tarea grande, lista los archivos que vas a tocar. Cambios enfocados, sin refactorizar lo que no forme parte de la tarea.
- Entrega los archivos completos, indicando el nombre de cada uno, y termina con un resumen: qué cambió, qué no se tocó y cómo comprobarlo.
- Si una petición contradice estas reglas, avísame antes de hacerla.

## Interfaz y accesibilidad

- Usa HTML semántico, etiquetas visibles, nombres accesibles para controles y navegación completa con teclado.
- Mantén contraste AA, foco visible, objetivos táctiles cómodos y estados de carga, error y vacío comprensibles.
- La interfaz debe funcionar desde móvil hasta escritorio (≥ 1024 px con layout propio), respetar las áreas seguras del móvil y evitar el desplazamiento horizontal.
- Mobile-first. Modo claro y oscuro: el tema inicial sale de `prefers-color-scheme` y se puede cambiar desde Más; se aplica con `[data-theme]` en `<html>`.
- Todo color, radio, sombra, espaciado y tipografía como variables CSS (design tokens) en `src/styles/`. Sin valores sueltos en los componentes.
- Respeta `prefers-reduced-motion` en animaciones.
- No uses el color como única forma de transmitir un estado.
- Usa `aria-pressed` en botones de alternancia (por ejemplo, ocultar importes) y `aria-live` para mensajes de estado o error.
- Los iconos son SVG inline o sprite propio, con `aria-hidden` si son decorativos.

## Skills de interfaz
- Para decisiones visuales, usa frontend-design, respetando los tokens de `src/styles/base.css` y el
  estilo descrito en esta guía. Nunca inventes una estética distinta.
- Antes de entregar cambios de interfaz, pasa web-design-guidelines sobre los archivos modificados
  y corrige lo que señale.

## Dirección de diseño

Estilo «Violeta y sol»: cálido y alegre, que se sienta «como en casa». Sustituye al anterior «Sobremesa» (ciruela y azafrán). Los tokens (claro y oscuro) están en `src/styles/base.css` y son la fuente de verdad.

- Fondo lila muy claro; tarjetas blancas con esquinas redondeadas (14–32 px) y sombras suaves con tinte violeta. Tipografía Rubik.
- Tarjeta principal violeta, de color liso (sin degradados), con la cifra en amarillo sol, decimales más pequeños e ingresos y gastado a la derecha. El violeta es lo bastante profundo para que el amarillo se lea también en los decimales (AA).
- Amarillo sol en las acciones principales (más intenso al pasar el ratón) y también en el ahorro: es una decisión consciente de la dueña. Violeta para enlaces y lila para elementos secundarios.
- Cada categoría tiene icono, tono de fondo y un color fijo en los gráficos (`--cat-*`); el ahorro siempre en amarillo sol. El color nunca va solo: siempre con nombre o icono.
- Listas de movimientos agrupadas por día: icono de categoría, título, subtítulo e importe (ingresos en verde con +, gastos con −).
- Móvil: navegación inferior flotante con el botón de añadir en el centro. Escritorio: barra lateral y grid con columna principal y columna de últimos movimientos.
- Icono de la app: «El guiño, dibujado» (bote amarillo sol con contorno de tinta, tapa lila saltando, boca abierta y chispas sobre fondo violeta).

Alcance en tareas de diseño: `src/index.html`, `src/styles/`, `src/shared/ui.ts`, los componentes y directivas visuales de `src/shared/` (`*.component.ts`, `*.directive.ts`), los `*.component.ts/html` de `src/features/` y de `src/app/` y, solo para conectar eventos o IDs, `src/main.ts`. No toques `calc`, `format`, `io`, `validate`, `types`, `storage`, `store.service`, `session.service`, los servicios de cada funcionalidad (`src/features/*/*.service.ts`, salvo `expense-dialog.service.ts`) ni `src/firebase/`. Conserva todos los IDs y atributos que el código TypeScript enlaza.

## Estructura

La organización sigue la idea de Angular: `core/` para lo que existe una sola vez, `shared/` para lo que se reutiliza y `features/` para cada funcionalidad.

- `src/main.ts`: lee y quita de la dirección el enlace `?nuevo=1…` (para que el sprite funcione con `<base>`) y arranca Angular con `bootstrapApplication`.
- `src/app/`: la aplicación.
  - `app.config.ts`: proveedores (router con `withHashLocation()`, service worker, errores globales).
  - `app.routes.ts`: rutas perezosas de cada pantalla, con título y entrada de navegación.
  - `app.component.ts/html`: carcasa; sesión → sincronización, navegación lateral e inferior, selector de mes (con View Transition), ocultar importes, enlace de nuevo movimiento, registro de gastos fijos vencidos y barra de actualización.
  - `expense-link.token.ts`: `InjectionToken` con el enlace de nuevo movimiento leído en `main.ts`.
- `src/core/`: lo que existe una sola vez.
  - `types.ts`, `config.ts`, `validate.ts`: modelo, constantes y validación.
  - `store.service.ts`: el almacén (estado en signals, sincronización, `requireWritable` y `saveFinancialSettings`).
  - `session.service.ts`: sesión con signals, entrar y salir. `storage.ts`: migración desde almacenamiento heredado.
  - `categories.ts`: lista de categorías de cada persona, icono y color automáticos, plan de borrado y detección en la entrada rápida (módulo puro).
- `src/shared/`: piezas reutilizables.
  - `calc.ts`, `format.ts`: cálculos y formato (módulos puros). `format.pipes.ts`: pipes `money`, `signedMoney`, `compactMoney`, `pct`, `shortDate`, `dayHeading` y `month` que llaman a `format.ts`.
  - `ui.ts`: ayudas puras para las plantillas (tono y color de categoría, títulos de mes, agrupar por día, series de las columnas…).
  - `icon.component.ts` (`svg[appIcon]`), `blob.component.ts` (iconos de categoría), `status-pill.component.ts`, `month-columns.component.ts` (columnas de lo que sobra cada mes en Análisis y Ahorro), `hero-amount.directive.ts` (animación de la cifra principal) y `backdrop-close.directive.ts` (cerrar un `<dialog>` al pulsar fuera).
  - `login.component.ts`, `sync-banner.component.ts`, `sync-status.ts`: acceso con Google y aviso de sincronización.
  - `toast.service.ts` + `toast.component.ts`, `theme.service.ts`, `pwa.service.ts` (actualizaciones e instalación) y `row-menus.ts` (menús «⋯»).
- `src/firebase/`: `firebase.providers.ts` (tokens de la app, Auth y Firestore), `auth.service.ts`, `repository.service.ts`, y las piezas puras `config.ts`, `paths.ts`, `mappers.ts`, `diff.ts` y los mensajes de error.
- `src/features/`: una carpeta por funcionalidad, cada pantalla con `<nombre>.component.ts` y `.html`.
  - `home/`: pantalla Inicio.
  - `movements/`: `movements.service.ts` (añadir, editar, borrar y deshacer), `movements.component` (lista del mes), `expense-dialog.component` (diálogo de añadir o editar y entrada rápida), `expense-dialog.service.ts` (abrirlo desde cualquier sitio), `quick-entry.ts` (intérprete de «12 café ayer», puro) y `expense-link.ts` (abrir el diálogo relleno desde un enlace, puro).
  - `analysis/`: pantalla Análisis: reparto del mes (`donut.component.ts`), ahorro de los últimos meses y desglose.
  - `savings/`: `savings.ts` (ahorro acumulado y validación de la base y los ajustes, puro), `savings.service.ts` y `savings.component` (pantalla Ahorro y sus ventanas).
  - `income/`, `budget/`, `goals/`, `categories/`: cada una con `<nombre>.service.ts` y `<nombre>.component`.
  - `recurring/`: `recurring.ts` (si un gasto fijo ya está registrado y su fecha de cargo, puro), `recurring.service.ts` (incluye el registro automático) y `recurring.component`.
  - `backup/`: `io.ts` (importar, exportar y combinar copias, puro), `backup.service.ts` (reemplazar los datos) y `backup.component`.
  - `more/`: pantalla Más: resumen de cada sección, tema e instalación.
- `src/styles/`: `base.css` (tokens, tema y fuente), `layout.css` (estructura y navegación), `components.css` (piezas compartidas) y `screens.css` (estilos de cada pantalla). Son estilos globales (en `angular.json`); los componentes no llevan estilos propios.
- `src/assets/fonts/`: fuente Rubik y su licencia.
- `angular.json`: compilación, `baseHref` `/gastos-app/`, estilos y service worker. `ngsw-config.json`: qué guarda el service worker. `public/manifest.webmanifest`: manifiesto. El objetivo `test` de `angular.json` lanza `tests/**/*.test.ts` con `tsconfig.spec.json`.
- `tests/`: pruebas unitarias de cálculos, validación, importación, autenticación, sincronización y mappers.
