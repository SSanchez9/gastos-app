import type { AppState, WalletKind } from "../../core/types";
import { eurosToCents, formatDate, formatMoney, getTodayIso } from "../../shared/format";
import { clearPlannerError, form, input, showPlannerError } from "../../shared/forms";
import {
  createBlob,
  createIcon,
  createMoney,
  createOption,
  dom,
  el,
  type Tone,
} from "../../shared/ui";
import { createWallet, deleteWallet, transferBetweenWallets } from "./wallets.actions";

const WALLET_LOOK: Record<WalletKind, { icon: string; tone: Tone; label: string }> = {
  bank: { icon: "wallet", tone: "sky", label: "Banco" },
  cash: { icon: "wallet", tone: "mint", label: "Efectivo" },
  card: { icon: "wallet", tone: "lilac", label: "Tarjeta" },
  savings: { icon: "jar", tone: "mint", label: "Ahorro" },
  investment: { icon: "chart", tone: "peach", label: "Inversión" },
};

/**
 * Pinta la pantalla Carteras y rellena los desplegables de cartera del formulario de
 * movimientos y de los traspasos.
 */
export function renderWallets(state: AppState): void {
  const wallets = state.data.wallets ?? [];
  const populateWalletSelect = (select: HTMLSelectElement, emptyLabel: string): void => {
    const previous = select.value;
    select.replaceChildren(
      createOption("", emptyLabel),
      ...wallets.map((wallet) => createOption(wallet.id, wallet.name)),
    );
    if (wallets.some((wallet) => wallet.id === previous)) select.value = previous;
    else if (emptyLabel === "Selecciona una cartera" && wallets[0])
      select.value = wallets[0].id;
  };
  populateWalletSelect(dom.wallet, "Sin asignar");
  for (const id of ["transfer-from", "transfer-to"]) {
    const select = document.getElementById(id);
    if (select instanceof HTMLSelectElement)
      populateWalletSelect(select, "Selecciona una cartera");
  }
  const transferTo = document.getElementById("transfer-to");
  if (
    transferTo instanceof HTMLSelectElement &&
    wallets.length > 1 &&
    transferTo.value === wallets[0]?.id
  )
    transferTo.value = wallets[1]?.id ?? "";
  const walletsList = document.getElementById("wallets-list");
  const walletsEmpty = document.getElementById("wallets-empty");
  if (walletsList instanceof HTMLUListElement) {
    walletsList.replaceChildren(
      ...wallets.map((wallet) => {
        const look = WALLET_LOOK[wallet.kind];
        const spentFromWallet = state.data.expenses
          .filter((expense) => expense.walletId === wallet.id)
          .reduce((total, expense) => total + expense.amountCents, 0);
        const outgoing = (state.data.transfers ?? [])
          .filter((transfer) => transfer.fromWalletId === wallet.id)
          .reduce((total, transfer) => total + transfer.amountCents, 0);
        const incoming = (state.data.transfers ?? [])
          .filter((transfer) => transfer.toWalletId === wallet.id)
          .reduce((total, transfer) => total + transfer.amountCents, 0);
        const item = el("li", "tile");
        const top = el("div", "tile__top");
        const remove = el("button", "icon-btn icon-btn--danger");
        remove.type = "button";
        remove.setAttribute("aria-label", `Eliminar la cartera ${wallet.name}`);
        remove.append(createIcon("trash", "icon icon--sm"));
        remove.dataset["action"] = "wallet-delete";
        remove.dataset["id"] = wallet.id;
        top.append(createBlob(look.icon, look.tone), remove);
        item.append(
          top,
          el("h2", "tile__title", wallet.name),
          createMoney(
            wallet.openingCents - spentFromWallet - outgoing + incoming,
            "tile__value",
          ),
          el(
            "p",
            "tile__text",
            `${look.label}. Saldo inicial ${formatMoney(wallet.openingCents)}`,
          ),
        );
        return item;
      }),
    );
  }
  if (walletsEmpty) walletsEmpty.hidden = wallets.length > 0;

  const transfersSection = document.getElementById("transfers-section");
  const transfersList = document.getElementById("transfers-list");
  if (transfersSection && transfersList instanceof HTMLUListElement) {
    const transfers = [...(state.data.transfers ?? [])].sort(
      (a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt,
    );
    const walletName = (id: string): string =>
      wallets.find((wallet) => wallet.id === id)?.name ?? "Cartera eliminada";
    transfersList.replaceChildren(
      ...transfers.map((transfer) => {
        const row = el("li", "row");
        const text = el("span", "row__text");
        text.append(
          el(
            "span",
            "row__title",
            `De ${walletName(transfer.fromWalletId)} a ${walletName(transfer.toWalletId)}`,
          ),
          el("span", "row__meta", formatDate(transfer.date)),
        );
        row.append(
          createBlob("swap", "lilac"),
          text,
          createMoney(transfer.amountCents, "row__amount"),
        );
        return row;
      }),
    );
    transfersSection.hidden = transfers.length === 0;
  }
}

/** Conecta los formularios de carteras y traspasos y el borrado de carteras. */
export function mountWallets(): void {
  form("wallet-form")?.addEventListener("submit", (event) => {
    event.preventDefault();
    clearPlannerError("wallet-error");
    const name = input("wallet-name")?.value.trim() ?? "";
    const openingCents = eurosToCents(input("wallet-opening")?.value ?? "");
    const kind = document.getElementById("wallet-kind");
    if (!name || openingCents === null || !(kind instanceof HTMLSelectElement)) {
      showPlannerError("wallet-error", "Introduce un nombre y saldo inicial válido.");
      return;
    }
    void createWallet({ name, openingCents, kind: kind.value as WalletKind }).then(
      (result) => {
        if (!result.ok) showPlannerError("wallet-error", result.error);
        else form("wallet-form")?.reset();
      },
    );
  });

  form("transfer-form")?.addEventListener("submit", (event) => {
    event.preventDefault();
    clearPlannerError("transfer-error");
    const from = document.getElementById("transfer-from");
    const to = document.getElementById("transfer-to");
    const amountCents = eurosToCents(input("transfer-amount")?.value ?? "");
    if (
      !(from instanceof HTMLSelectElement) ||
      !(to instanceof HTMLSelectElement) ||
      !from.value ||
      !to.value ||
      amountCents === null
    ) {
      showPlannerError(
        "transfer-error",
        "Elige dos carteras distintas e introduce un importe válido.",
      );
      return;
    }
    void transferBetweenWallets({
      fromWalletId: from.value,
      toWalletId: to.value,
      amountCents,
      date: getTodayIso(),
      note: "Traspaso",
    }).then((result) => {
      if (!result.ok) showPlannerError("transfer-error", result.error);
      else input("transfer-amount")!.value = "";
    });
  });

  document.getElementById("wallets-list")?.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLButtonElement>(
      "button[data-action='wallet-delete']",
    );
    const id = button?.dataset["id"];
    if (!id || !window.confirm("¿Eliminar esta cartera?")) return;
    void deleteWallet(id).then((result) => {
      if (!result.ok) window.alert(result.error);
    });
  });
}
