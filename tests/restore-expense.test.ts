import { TestBed } from "@angular/core/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { StoreService } from "../src/core/store.service";
import type { Expense, Result } from "../src/core/types";
import { MovementsService } from "../src/features/movements/movements.service";
import { RepositoryService } from "../src/firebase/repository.service";

// Almacén y repositorio simulados (inyectados con TestBed): ninguna prueba escribe en
// Firestore.
const mocks = {
  expenses: [] as Expense[],
  writable: { ok: true, value: "user-1" } as Result<string>,
  createExpense: vi.fn<(userId: string, expense: Expense) => Promise<Result<null>>>(),
};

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
  let service: MovementsService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: StoreService,
          useValue: {
            state: () => ({ data: { expenses: mocks.expenses } }),
            requireWritable: () => mocks.writable,
          },
        },
        { provide: RepositoryService, useValue: { createExpense: mocks.createExpense } },
      ],
    });
    mocks.expenses = [];
    mocks.writable = { ok: true, value: "user-1" };
    mocks.createExpense.mockReset();
    mocks.createExpense.mockResolvedValue({ ok: true, value: null });
    service = TestBed.inject(MovementsService);
  });

  it("vuelve a guardar el movimiento con su mismo id y todos sus datos", async () => {
    await expect(service.restoreExpense(deleted)).resolves.toEqual({
      ok: true,
      value: null,
    });
    expect(mocks.createExpense).toHaveBeenCalledWith("user-1", deleted);
  });

  it("si el movimiento ya está, no escribe nada (repetirlo no duplica)", async () => {
    mocks.expenses = [deleted];
    await expect(service.restoreExpense(deleted)).resolves.toEqual({
      ok: true,
      value: null,
    });
    expect(mocks.createExpense).not.toHaveBeenCalled();
  });

  it("sin conexión o sin sesión devuelve el error y no escribe", async () => {
    mocks.writable = { ok: false, error: "Sin conexión: no se pueden guardar cambios." };
    await expect(service.restoreExpense(deleted)).resolves.toEqual(mocks.writable);
    expect(mocks.createExpense).not.toHaveBeenCalled();
  });

  it("devuelve el error de Firestore si falla al guardar", async () => {
    mocks.createExpense.mockResolvedValue({ ok: false, error: "Sin permiso." });
    await expect(service.restoreExpense(deleted)).resolves.toEqual({
      ok: false,
      error: "Sin permiso.",
    });
  });
});
