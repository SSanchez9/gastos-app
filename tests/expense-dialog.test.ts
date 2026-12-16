import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ComponentFixture } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { builtInCategory } from "../src/core/categories";
import { StoreService } from "../src/core/store.service";
import { IncomeService } from "../src/features/income/income.service";
import { ExpenseDialogComponent } from "../src/features/movements/expense-dialog.component";
import { MovementsService } from "../src/features/movements/movements.service";
import { parseQuickIncome } from "../src/features/movements/quick-entry";
import { getTodayIso } from "../src/shared/format";

describe("parseQuickIncome", () => {
  it("entiende un «+» delante del importe", () => {
    expect(parseQuickIncome("+1500 nómina")).toEqual({
      amount: "1500,00",
      title: "nómina",
      date: getTodayIso(),
    });
    expect(parseQuickIncome("+ 1.500,50 € paga extra ayer")).toMatchObject({
      amount: "1500,50",
      title: "paga extra",
    });
    expect(parseQuickIncome("+1.500 nómina")?.amount).toBe("1500,00");
  });

  it("detecta «ingreso» y «nómina», con o sin acento y en cualquier orden", () => {
    expect(parseQuickIncome("Nomina 1.500")).toMatchObject({
      amount: "1500,00",
      title: "Nomina",
    });
    expect(parseQuickIncome("20 ingreso regalo ayer")).toMatchObject({
      amount: "20,00",
      title: "regalo",
    });
    expect(parseQuickIncome("ingreso de 50 €")).toMatchObject({
      amount: "50,00",
      title: "Ingreso",
    });
  });

  it("no confunde un gasto ni un importe no válido con un ingreso", () => {
    expect(parseQuickIncome("12 café")).toBeNull();
    expect(parseQuickIncome("+nómina")).toBeNull();
    expect(parseQuickIncome("+0 nómina")).toBeNull();
  });
});

// Servicios simulados: ninguna prueba escribe en Firestore.
describe("Diálogo de añadir movimiento", () => {
  const addExpense = vi.fn();
  const addIncomeEntry = vi.fn();
  const setSelectedMonth = vi.fn();
  let fixture: ComponentFixture<ExpenseDialogComponent>;
  let root: HTMLElement;

  function query<T extends HTMLElement>(selector: string): T {
    const element = root.querySelector<T>(selector);
    if (element === null) throw new Error(`No existe ${selector}`);
    return element;
  }
  function click(selector: string): void {
    query(selector).click();
    fixture.detectChanges();
  }
  function type(selector: string, value: string): void {
    const input = query<HTMLInputElement>(selector);
    input.value = value;
    input.dispatchEvent(new Event("input"));
    fixture.detectChanges();
  }
  async function submit(): Promise<void> {
    query("#expense-form").dispatchEvent(new Event("submit"));
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(() => {
    const categories = [builtInCategory("social"), builtInCategory("otros")];
    for (const mock of [addExpense, addIncomeEntry, setSelectedMonth]) mock.mockReset();
    addExpense.mockImplementation((input: object) =>
      Promise.resolve({ ok: true, value: { id: "e1", ...input } }),
    );
    addIncomeEntry.mockImplementation((input: object) =>
      Promise.resolve({ ok: true, value: { id: "i1", ...input } }),
    );
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: StoreService,
          useValue: {
            categories: signal(categories),
            state: signal({ data: { expenses: [] } }),
            categoryFilter: signal("all"),
            category: (id: string) =>
              categories.find((item) => item.id === id) ?? builtInCategory("otros"),
            setSelectedMonth,
            setCategoryFilter: vi.fn(),
          },
        },
        { provide: MovementsService, useValue: { addExpense } },
        { provide: IncomeService, useValue: { addIncomeEntry } },
      ],
    });
    fixture = TestBed.createComponent(ExpenseDialogComponent);
    root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  });

  it("guarda un gasto por defecto", async () => {
    type("#expense-amount", "12,50");
    type("#expense-date", "2026-12-16");
    expect(query("#expense-submit").textContent).toContain("Añadir gasto");
    await submit();
    expect(addExpense).toHaveBeenCalledWith({
      amountCents: 1250,
      category: "social",
      date: "2026-12-16",
      note: "",
    });
    expect(addIncomeEntry).not.toHaveBeenCalled();
  });

  it("al pasar a ingreso conserva lo escrito, oculta la categoría y guarda un ingreso", async () => {
    type("#expense-amount", "1.500");
    type("#expense-note", "Nómina");
    type("#expense-date", "2026-11-30");
    click("#entry-kind-income");
    expect(query("#expense-category-field").hasAttribute("inert")).toBe(true);
    expect(query<HTMLInputElement>("#expense-note").required).toBe(true);
    await submit();
    expect(addIncomeEntry).toHaveBeenCalledWith({
      title: "Nómina",
      amountCents: 150000,
      date: "2026-11-30",
    });
    expect(addExpense).not.toHaveBeenCalled();
    expect(setSelectedMonth).toHaveBeenCalledWith("2026-11");
  });

  it("si el ingreso no se guarda, muestra el error y no borra lo escrito", async () => {
    addIncomeEntry.mockResolvedValue({ ok: false, error: "Sin conexión." });
    click("#entry-kind-income");
    type("#expense-amount", "20");
    type("#expense-note", "Devolución");
    await submit();
    expect(query("#expense-error").textContent).toContain("Sin conexión.");
    expect(query<HTMLInputElement>("#expense-amount").value).toBe("20");
  });

  async function quickAdd(text: string): Promise<void> {
    type("#quick-entry-input", text);
    click("#quick-entry-submit");
    // Deja terminar el guardado simulado (varias promesas encadenadas).
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  }

  it("la entrada rápida con «nómina» guarda un ingreso", async () => {
    type("#quick-entry-input", "1500 nómina");
    expect(query("#quick-entry-preview").textContent).toContain("Ingreso");
    await quickAdd("1500 nómina");
    expect(addIncomeEntry).toHaveBeenCalledWith({
      title: "nómina",
      amountCents: 150000,
      date: getTodayIso(),
    });
    expect(addExpense).not.toHaveBeenCalled();
  });

  it("la entrada rápida sin esas palabras guarda un gasto", async () => {
    await quickAdd("12 social");
    expect(addExpense).toHaveBeenCalledWith(
      expect.objectContaining({ amountCents: 1200, category: "social" }),
    );
    expect(addIncomeEntry).not.toHaveBeenCalled();
  });

  it("si la entrada rápida no se guarda, abre el formulario relleno con el error", async () => {
    addIncomeEntry.mockResolvedValue({ ok: false, error: "Sin conexión." });
    await quickAdd("20 ingreso regalo");
    expect(query("#quick-entry-panel").hidden).toBe(true);
    expect(query("#expense-error").textContent).toContain("Sin conexión.");
    expect(query<HTMLInputElement>("#expense-note").value).toBe("regalo");
  });

  it("«completo» enseña el selector y pasa lo escrito al formulario", () => {
    expect(query("#entry-kind").hidden).toBe(true);
    type("#quick-entry-input", "1500 nómina");
    click("#show-complete-expense");
    expect(query("#entry-kind").hidden).toBe(false);
    expect(query("#entry-kind-income").getAttribute("aria-pressed")).toBe("true");
    expect(query<HTMLInputElement>("#expense-amount").value).toBe("1500,00");
    expect(query<HTMLInputElement>("#expense-note").value).toBe("nómina");
  });

  it("distingue el importe vacío del escrito", () => {
    const figure = query(".amount-input");
    expect(figure.classList).toContain("amount-input--empty");
    type("#expense-amount", "5");
    expect(figure.classList).not.toContain("amount-input--empty");
  });
});
