import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Expense, Result } from "../src/core/types";

// Almacén y repositorio simulados: ninguna prueba escribe en Firestore.
const mocks = vi.hoisted(() => ({
  expenses: [] as Expense[],
  writable: { ok: true, value: "user-1" } as Result<string>,
  createExpense: vi.fn<(userId: string, expense: Expense) => Promise<Result<null>>>(),
}));

vi.mock("../src/core/store", () => ({
  getState: () => ({ data: { expenses: mocks.expenses } }),
  requireWritable: () => mocks.writable,
}));
vi.mock("../src/firebase/repository", () => ({
  createExpense: mocks.createExpense,
}));

import { restoreExpense } from "../src/features/movements/movements.actions";

const deleted: Expense = {
  id: "recurring-r1-2026-11",
  amountCents: 3500,
  category: "personal",
  date: "2026-11-01",
  note: "Pago fijo: Gimnasio",
  walletId: "w1",
  recurringId: "r1",
  recurringMonth: "2026-11",
  createdAt: 100,
  updatedAt: 200,
};

describe("restoreExpense (Deshacer un borrado)", () => {
  beforeEach(() => {
    mocks.expenses = [];
    mocks.writable = { ok: true, value: "user-1" };
    mocks.createExpense.mockReset();
    mocks.createExpense.mockResolvedValue({ ok: true, value: null });
  });

  it("vuelve a guardar el movimiento con su mismo id y todos sus datos", async () => {
    await expect(restoreExpense(deleted)).resolves.toEqual({ ok: true, value: null });
    expect(mocks.createExpense).toHaveBeenCalledWith("user-1", deleted);
  });

  it("si el movimiento ya está, no escribe nada (repetirlo no duplica)", async () => {
    mocks.expenses = [deleted];
    await expect(restoreExpense(deleted)).resolves.toEqual({ ok: true, value: null });
    expect(mocks.createExpense).not.toHaveBeenCalled();
  });

  it("sin conexión o sin sesión devuelve el error y no escribe", async () => {
    mocks.writable = { ok: false, error: "Sin conexión: no se pueden guardar cambios." };
    await expect(restoreExpense(deleted)).resolves.toEqual(mocks.writable);
    expect(mocks.createExpense).not.toHaveBeenCalled();
  });

  it("devuelve el error de Firestore si falla al guardar", async () => {
    mocks.createExpense.mockResolvedValue({ ok: false, error: "Sin permiso." });
    await expect(restoreExpense(deleted)).resolves.toEqual({
      ok: false,
      error: "Sin permiso.",
    });
  });
});
