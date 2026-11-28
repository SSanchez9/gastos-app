import { getState, saveFinancialSettings } from "../../core/state";
import type { Result, Wallet, WalletKind, WalletTransfer } from "../../core/types";
import { isValidIsoDate } from "../../shared/format";
import { getWalletBalance } from "./wallets";

export function createWallet(input: {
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
  return saveFinancialSettings({ wallets: [...(getState().data.wallets ?? []), wallet] });
}

export function deleteWallet(id: string): Promise<Result<null>> {
  if (
    getState().data.expenses.some((item) => item.walletId === id) ||
    (getState().data.transfers ?? []).some(
      (item) => item.fromWalletId === id || item.toWalletId === id,
    )
  ) {
    return Promise.resolve({
      ok: false,
      error:
        "Esta cartera tiene movimientos. Conserva su historial o elimina primero esos movimientos.",
    });
  }
  return saveFinancialSettings({
    wallets: (getState().data.wallets ?? []).filter((wallet) => wallet.id !== id),
  });
}

export function transferBetweenWallets(
  input: Omit<WalletTransfer, "id" | "createdAt">,
): Promise<Result<null>> {
  if (
    input.fromWalletId === input.toWalletId ||
    !(getState().data.wallets ?? []).some((wallet) => wallet.id === input.fromWalletId) ||
    !(getState().data.wallets ?? []).some((wallet) => wallet.id === input.toWalletId) ||
    !Number.isSafeInteger(input.amountCents) ||
    input.amountCents <= 0 ||
    !isValidIsoDate(input.date)
  )
    return Promise.resolve({
      ok: false,
      error: "Revisa las carteras, la fecha y el importe del traspaso.",
    });
  if (getWalletBalance(getState().data, input.fromWalletId) < input.amountCents)
    return Promise.resolve({
      ok: false,
      error: "La cartera de origen no tiene saldo suficiente.",
    });
  const transfer: WalletTransfer = {
    ...input,
    id: crypto.randomUUID(),
    createdAt: Date.now(),
  };
  return saveFinancialSettings({
    transfers: [...(getState().data.transfers ?? []), transfer],
  });
}
