import { describe, expect, it } from "vitest";
import { getOpenSavingsMonth, getSavingsOverview } from "../src/features/savings/savings";
import type { AppData, Expense, SavingsAdjustment } from "../src/core/types";

function expense(id: string, amountCents: number, date: string): Expense {
  return {
    id,
    amountCents,
    category: "otros",
    date,
    note: "",
    createdAt: 1,
    updatedAt: 1,
  };
}

function adjustment(
  id: string,
  kind: SavingsAdjustment["kind"],
  amountCents: number,
  date: string,
): SavingsAdjustment {
  return { id, kind, title: id, amountCents, date, createdAt: 1, updatedAt: 1 };
}

/** Base de 1.000 € en octubre; sueldo de 2.000 € en octubre, noviembre y diciembre. */
function sample(): AppData {
  return {
    version: 1,
    expenses: [
      expense("oct", 150000, "2026-10-10"), // sobra 500
      expense("nov", 170000, "2026-11-10"), // sobra 300
      expense("dic", 20000, "2026-12-02"), // sobra 1.800, pero el mes acaba de empezar
    ],
    income: {
      byMonth: { "2026-10": 200000, "2026-11": 200000, "2026-12": 200000 },
    },
    savings: {
      baseCents: 100000,
      baseMonth: "2026-10",
      adjustments: [adjustment("regalo", "in", 5000, "2026-12-01")],
    },
  };
}

describe("mes en curso en el ahorro", () => {
  it("el mes en curso es el último con sueldo apuntado", () => {
    expect(getOpenSavingsMonth(sample())).toBe("2026-12");
    expect(
      getOpenSavingsMonth({ version: 1, expenses: [], income: { byMonth: {} } }),
    ).toBeNull();
  });

  it("no suma lo que sobra en el mes en curso", () => {
    const overview = getSavingsOverview(sample(), "2026-12");
    expect(overview?.openMonth).toBe("2026-12");
    expect(overview?.surplusCents).toBe(50000 + 30000);
    expect(overview?.countedMonths).toBe(2);
    expect(overview?.missingIncomeMonths).toEqual([]);
    // Lo que sobra en diciembre se sigue mostrando, pero no entra en el total.
    expect(overview?.monthSurplusCents).toBe(180000);
    // Los ajustes del mes en curso sí cuentan: es dinero que ya se ha movido.
    expect(overview?.totalCents).toBe(100000 + 80000 + 5000);
  });

  it("los meses anteriores al mes en curso suman con normalidad", () => {
    expect(getSavingsOverview(sample(), "2026-11")?.totalCents).toBe(
      100000 + 50000 + 30000,
    );
  });

  it("el historial no suma el mes en curso", () => {
    const history = getSavingsOverview(sample(), "2026-12")?.history ?? [];
    expect(history.slice(-3).map((item) => item.totalCents)).toEqual([
      150000, 180000, 185000,
    ]);
  });

  it("al apuntar el sueldo siguiente, el mes anterior pasa a sumar", () => {
    const data = sample();
    data.income.byMonth["2027-01"] = 200000;
    const overview = getSavingsOverview(data, "2026-12");
    expect(overview?.openMonth).toBe("2027-01");
    expect(overview?.totalCents).toBe(100000 + 50000 + 30000 + 180000 + 5000);
  });

  it("cuenta también los ingresos con título, no solo income.byMonth", () => {
    const data = sample();
    data.incomeEntries = [
      {
        id: "nomina-ene",
        title: "Nómina",
        amountCents: 200000,
        date: "2027-01-27",
        createdAt: 1,
        updatedAt: 1,
      },
    ];
    expect(getOpenSavingsMonth(data)).toBe("2027-01");
    // Diciembre deja de estar en curso y ya suma lo que sobró.
    expect(getSavingsOverview(data, "2026-12")?.totalCents).toBe(
      100000 + 50000 + 30000 + 180000 + 5000,
    );
  });
});
