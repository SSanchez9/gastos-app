import { describe, expect, it } from "vitest";
import { budgetLevel } from "../src/features/budget/budget";

describe("budgetLevel", () => {
  const budget = 100_000; // 1.000,00 €

  it("verde mientras queda el 75 % o más", () => {
    expect(budgetLevel(0, budget)).toBe("ok");
    expect(budgetLevel(25_000, budget)).toBe("ok");
  });

  it("naranja cuando queda entre el 25 % y el 75 %", () => {
    expect(budgetLevel(25_001, budget)).toBe("low");
    expect(budgetLevel(75_000, budget)).toBe("low");
  });

  it("rojo cuando queda menos del 25 %", () => {
    expect(budgetLevel(75_001, budget)).toBe("danger");
    expect(budgetLevel(99_999, budget)).toBe("danger");
  });

  it("negro al llegar al límite o pasarse", () => {
    expect(budgetLevel(100_000, budget)).toBe("over");
    expect(budgetLevel(150_000, budget)).toBe("over");
  });

  it("con límite cero, cualquier gasto es pasarse", () => {
    expect(budgetLevel(0, 0)).toBe("ok");
    expect(budgetLevel(1, 0)).toBe("over");
  });
});
