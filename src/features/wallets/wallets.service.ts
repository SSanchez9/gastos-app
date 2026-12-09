import { Injectable, inject } from "@angular/core";
import { StoreService } from "../../core/store.service";
import type { Result, Wallet, WalletKind, WalletTransfer } from "../../core/types";
import { isValidIsoDate } from "../../shared/format";
import { getWalletBalance } from "./wallets";

/** Escrituras de Carteras y traspasos entre ellas. */
@Injectable({ providedIn: "root" })
export class WalletsService {
  private readonly store = inject(StoreService);

  createWallet(input: {
    name: string;
    kind: WalletKind;
    openingCents: number;
  }): Promise<Result<null>> {
    const name = input.name.trim();
    if (
      !name ||
      name.length > 60 ||
      !Number.isSafeInteger(input.openingCents) ||
      input.openingCents < 0
    )
      return Promise.resolve({
        ok: false,
        error: "Revisa el nombre y el saldo inicial de la cartera.",
      });
    const wallet: Wallet = {
      id: crypto.randomUUID(),
      ...input,
      name,
      createdAt: Date.now(),
    };
    return this.store.saveFinancialSettings({
      wallets: [...(this.store.state().data.wallets ?? []), wallet],
    });
  }

  deleteWallet(id: string): Promise<Result<null>> {
    const { data } = this.store.state();
    if (
      data.expenses.some((item) => item.walletId === id) ||
      (data.transfers ?? []).some(
        (item) => item.fromWalletId === id || item.toWalletId === id,
      )
    ) {
      return Promise.resolve({
        ok: false,
        error:
          "Esta cartera tiene movimientos. Conserva su historial o elimina primero esos movimientos.",
      });
    }
    return this.store.saveFinancialSettings({
      wallets: (data.wallets ?? []).filter((wallet) => wallet.id !== id),
    });
  }

  transferBetweenWallets(
    input: Omit<WalletTransfer, "id" | "createdAt">,
  ): Promise<Result<null>> {
    const { data } = this.store.state();
    const wallets = data.wallets ?? [];
    if (
      input.fromWalletId === input.toWalletId ||
      !wallets.some((wallet) => wallet.id === input.fromWalletId) ||
      !wallets.some((wallet) => wallet.id === input.toWalletId) ||
      !Number.isSafeInteger(input.amountCents) ||
      input.amountCents <= 0 ||
      !isValidIsoDate(input.date)
    )
      return Promise.resolve({
        ok: false,
        error: "Revisa las carteras, la fecha y el importe del traspaso.",
      });
    if (getWalletBalance(data, input.fromWalletId) < input.amountCents)
      return Promise.resolve({
        ok: false,
        error: "La cartera de origen no tiene saldo suficiente.",
      });
    const transfer: WalletTransfer = {
      ...input,
      id: crypto.randomUUID(),
      createdAt: Date.now(),
    };
    return this.store.saveFinancialSettings({
      transfers: [...(data.transfers ?? []), transfer],
    });
  }
}
