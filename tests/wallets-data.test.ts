import { TestBed } from "@angular/core/testing";
import { describe, expect, it, vi } from "vitest";
import { StoreService } from "../src/core/store.service";
import type { AppData, Expense } from "../src/core/types";
import { parseAppData } from "../src/core/validate";
import { MovementsService } from "../src/features/movements/movements.service";
import { RecurringService } from "../src/features/recurring/recurring.service";
import { RepositoryService } from "../src/firebase/repository.service";

// La app ya no muestra las carteras, pero lo guardado no se puede perder.
const expense: Expense = {
  id: "e1",
  amountCents: 1000,
  category: "otros",
  date: "2026-11-10",
  note: "",
  walletId: "w1",
  createdAt: 1,
  updatedAt: 1,
};
const data: AppData = {
  version: 1,
  expenses: [expense],
  income: { byMonth: {} },
  wallets: [{ id: "w1", name: "Banco", kind: "bank", openingCents: 5000, createdAt: 1 }],
  recurring: [
    {
      id: "r1",
      name: "Gimnasio",
      amountCents: 3500,
      category: "otros",
      dayOfMonth: 1,
      active: true,
      lastRunMonth: null,
    },
  ],
};

function setup() {
  const repository = {
    createExpense: vi.fn().mockResolvedValue({ ok: true, value: null }),
    updateExpense: vi.fn().mockResolvedValue({ ok: true, value: null }),
  };
  TestBed.configureTestingModule({
    providers: [
      {
        provide: StoreService,
        useValue: {
          state: () => ({ data, ui: { selectedMonth: "2026-12" } }),
          requireWritable: () => ({ ok: true, value: "user-1" }),
          saveFinancialSettings: vi.fn().mockResolvedValue({ ok: true, value: null }),
        },
      },
      { provide: RepositoryService, useValue: repository },
    ],
  });
  return repository;
}

describe("datos antiguos de carteras", () => {
  it("una copia con carteras se sigue leyendo entera", () => {
    const parsed = parseAppData(data);
    expect(parsed?.wallets).toEqual(data.wallets);
    expect(parsed?.expenses[0]?.walletId).toBe("w1");
  });

  it("editar un gasto conserva la cartera que tenía", async () => {
    const repository = setup();
    await TestBed.inject(MovementsService).updateExpense("e1", {
      amountCents: 2000,
      category: "otros",
      date: "2026-11-10",
      note: "nuevo",
    });
    expect(repository.updateExpense).toHaveBeenCalledWith(
      "user-1",
      expect.objectContaining({ amountCents: 2000, walletId: "w1" }),
    );
  });

  it("un gasto fijo nuevo ya no se asigna a ninguna cartera", async () => {
    const repository = setup();
    await TestBed.inject(RecurringService).registerRecurringExpense("r1");
    expect(repository.createExpense).toHaveBeenCalledOnce();
    expect(repository.createExpense.mock.calls[0]?.[1]).not.toHaveProperty("walletId");
  });
});
