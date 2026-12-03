import { describe, expect, it } from "vitest";
import { builtInCategory } from "../src/core/categories";
import type { Expense } from "../src/core/types";
import {
  guessCategoryFromHistory,
  parseQuickEntry,
  quickEntryDraft,
} from "../src/features/movements/quick-entry";

const categories = [
  builtInCategory("supermercado"),
  builtInCategory("social"),
  builtInCategory("personal"),
  builtInCategory("otros"),
];

function makeExpense(overrides: Partial<Expense> & Pick<Expense, "id">): Expense {
  return {
    amountCents: 1000,
    category: "otros",
    date: "2026-11-10",
    note: "",
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  };
}

describe("guessCategoryFromHistory", () => {
  it("usa la categoría con la que se apuntó antes la misma nota", () => {
    const history = [makeExpense({ id: "a", note: "Café", category: "social" })];
    expect(guessCategoryFromHistory("café", history, categories)).toBe("social");
  });

  it("no distingue tildes, mayúsculas ni espacios de más", () => {
    const history = [
      makeExpense({ id: "a", note: "  Cafe  con  leche ", category: "social" }),
    ];
    expect(guessCategoryFromHistory("café con leche", history, categories)).toBe(
      "social",
    );
  });

  it("elige la categoría más repetida", () => {
    const history = [
      makeExpense({ id: "a", note: "café", category: "social", date: "2026-11-01" }),
      makeExpense({ id: "b", note: "café", category: "social", date: "2026-11-02" }),
      makeExpense({ id: "c", note: "café", category: "personal", date: "2026-11-20" }),
    ];
    expect(guessCategoryFromHistory("café", history, categories)).toBe("social");
  });

  it("si empatan, gana la más reciente", () => {
    const history = [
      makeExpense({ id: "a", note: "café", category: "social", date: "2026-11-01" }),
      makeExpense({ id: "b", note: "café", category: "personal", date: "2026-11-20" }),
    ];
    expect(guessCategoryFromHistory("café", history, categories)).toBe("personal");
  });

  it("ignora categorías que ya no están en la lista", () => {
    const history = [makeExpense({ id: "a", note: "café", category: "coche" })];
    expect(guessCategoryFromHistory("café", history, categories)).toBeNull();
  });

  it("sin coincidencia exacta o sin texto devuelve null", () => {
    const history = [makeExpense({ id: "a", note: "café", category: "social" })];
    expect(guessCategoryFromHistory("café grande", history, categories)).toBeNull();
    expect(guessCategoryFromHistory("", history, categories)).toBeNull();
  });
});

describe("parseQuickEntry con historial", () => {
  const history = [makeExpense({ id: "a", note: "café", category: "social" })];

  it("usa el historial cuando no se escribe el nombre de una categoría", () => {
    expect(parseQuickEntry("12 café", categories, history)?.category).toBe("social");
  });

  it("el nombre escrito tiene prioridad sobre el historial", () => {
    expect(
      parseQuickEntry("12 café personal", categories, [
        makeExpense({ id: "b", note: "café personal", category: "social" }),
      ])?.category,
    ).toBe("personal");
  });

  it("sin historial se comporta como antes", () => {
    expect(parseQuickEntry("45 mercadona", categories)?.category).toBe("supermercado");
    expect(parseQuickEntry("12 café", categories)?.category).toBe("otros");
  });

  it("«ayer» y «hoy» no cuentan como parte de la nota", () => {
    expect(parseQuickEntry("3,50 café ayer", categories, history)).toMatchObject({
      amount: "3,50",
      words: "café",
      category: "social",
    });
  });
});

describe("quickEntryDraft", () => {
  it("pasa importe, nota y categoría al formulario completo", () => {
    const history = [makeExpense({ id: "a", note: "café", category: "social" })];
    expect(quickEntryDraft("12 café", categories, history)).toMatchObject({
      amount: "12",
      note: "café",
      category: "social",
    });
  });

  it("sin importe conserva el texto entero en la nota", () => {
    expect(quickEntryDraft("  cena con Ana ", categories)).toEqual({
      amount: "",
      note: "cena con Ana",
      category: null,
      date: null,
    });
  });

  it("sin texto no hay nada que pasar", () => {
    expect(quickEntryDraft("   ", categories)).toBeNull();
  });
});
