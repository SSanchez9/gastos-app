import { describe, expect, it } from "vitest";
import { formatCompactMoney } from "../src/shared/format";

// Intl separa cifra y unidad con espacios duros; se normalizan para comparar.
const compact = (cents: number): string => formatCompactMoney(cents).replace(/\s/g, " ");

describe("formatCompactMoney", () => {
  it("por debajo de mil, euros enteros", () => {
    expect(compact(96631)).toBe("966 €");
    expect(compact(-12000)).toBe("-120 €");
  });

  it("a partir de mil, un decimal para distinguir meses parecidos", () => {
    expect(compact(842000)).toBe("8,4 mil €");
    expect(compact(942000)).toBe("9,4 mil €");
    expect(compact(137000)).toBe("1,4 mil €");
  });

  it("sin decimal cuando es redondo", () => {
    expect(compact(800000)).toBe("8 mil €");
  });
});
