import type { AppData } from "../../core/types";

/** Saldo derivado: saldo inicial − gastos asignados − traspasos que salen + los que entran. */
export function getWalletBalance(data: AppData, walletId: string): number {
  const wallet = (data.wallets ?? []).find((item) => item.id === walletId);
  if (!wallet) return 0;
  const spent = data.expenses
    .filter((item) => item.walletId === walletId)
    .reduce((sum, item) => sum + item.amountCents, 0);
  const transferredOut = (data.transfers ?? [])
    .filter((item) => item.fromWalletId === walletId)
    .reduce((sum, item) => sum + item.amountCents, 0);
  const transferredIn = (data.transfers ?? [])
    .filter((item) => item.toWalletId === walletId)
    .reduce((sum, item) => sum + item.amountCents, 0);
  return wallet.openingCents - spent - transferredOut + transferredIn;
}
