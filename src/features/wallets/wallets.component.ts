import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from "@angular/core";
import { FormControl, FormGroup, ReactiveFormsModule } from "@angular/forms";
import { RouterLink } from "@angular/router";
import { StoreService } from "../../core/store.service";
import type { WalletKind } from "../../core/types";
import { BlobComponent } from "../../shared/blob.component";
import { eurosToCents, getTodayIso } from "../../shared/format";
import { MoneyPipe, ShortDatePipe } from "../../shared/format.pipes";
import { IconComponent } from "../../shared/icon.component";
import type { Tone } from "../../shared/ui";
import { getWalletBalance } from "./wallets";
import { WalletsService } from "./wallets.service";

const WALLET_LOOK: Record<WalletKind, { icon: string; tone: Tone; label: string }> = {
  bank: { icon: "wallet", tone: "sky", label: "Banco" },
  cash: { icon: "wallet", tone: "mint", label: "Efectivo" },
  card: { icon: "wallet", tone: "lilac", label: "Tarjeta" },
  savings: { icon: "jar", tone: "mint", label: "Ahorro" },
  investment: { icon: "chart", tone: "peach", label: "Inversión" },
};

const WALLET_KINDS: readonly WalletKind[] = [
  "bank",
  "cash",
  "card",
  "savings",
  "investment",
];

function isWalletKind(value: string): value is WalletKind {
  return (WALLET_KINDS as readonly string[]).includes(value);
}

/** Pantalla Carteras: saldos derivados y traspasos. */
@Component({
  selector: "section[appWallets]",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    RouterLink,
    IconComponent,
    BlobComponent,
    MoneyPipe,
    ShortDatePipe,
  ],
  host: { class: "app-screen", "aria-labelledby": "wallets-title" },
  templateUrl: "./wallets.component.html",
})
export class WalletsComponent {
  private readonly store = inject(StoreService);
  private readonly walletsService = inject(WalletsService);

  protected readonly wallets = computed(() => this.store.data().wallets ?? []);

  protected readonly tiles = computed(() => {
    const data = this.store.data();
    return this.wallets().map((wallet) => ({
      wallet,
      look: WALLET_LOOK[wallet.kind],
      balanceCents: getWalletBalance(data, wallet.id),
    }));
  });

  protected readonly transfers = computed(() => {
    const wallets = this.wallets();
    const walletName = (id: string): string =>
      wallets.find((wallet) => wallet.id === id)?.name ?? "Cartera eliminada";
    return [...(this.store.data().transfers ?? [])]
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)
      .map((transfer) => ({
        transfer,
        title: `De ${walletName(transfer.fromWalletId)} a ${walletName(transfer.toWalletId)}`,
      }));
  });

  // ---------- Nueva cartera ----------

  protected readonly walletForm = new FormGroup({
    name: new FormControl("", { nonNullable: true }),
    kind: new FormControl<string>("bank", { nonNullable: true }),
    opening: new FormControl("0", { nonNullable: true }),
  });
  protected readonly walletError = signal("");

  protected async addWallet(): Promise<void> {
    this.walletError.set("");
    const { name, kind, opening } = this.walletForm.getRawValue();
    const openingCents = eurosToCents(opening);
    if (!name.trim() || openingCents === null || !isWalletKind(kind)) {
      this.walletError.set("Introduce un nombre y saldo inicial válido.");
      return;
    }
    const result = await this.walletsService.createWallet({
      name: name.trim(),
      openingCents,
      kind,
    });
    if (!result.ok) this.walletError.set(result.error);
    else this.walletForm.reset();
  }

  protected async removeWallet(id: string): Promise<void> {
    if (!window.confirm("¿Eliminar esta cartera?")) return;
    const result = await this.walletsService.deleteWallet(id);
    if (!result.ok) window.alert(result.error);
  }

  // ---------- Traspasos ----------

  protected readonly transferForm = new FormGroup({
    from: new FormControl("", { nonNullable: true }),
    to: new FormControl("", { nonNullable: true }),
    amount: new FormControl("", { nonNullable: true }),
  });
  protected readonly transferError = signal("");

  constructor() {
    // Desde y Hacia empiezan en la primera y la segunda cartera; si la elegida se
    // borra, se vuelve a ellas.
    effect(() => {
      const wallets = this.wallets();
      untracked(() => {
        const { from, to } = this.transferForm.controls;
        const exists = (id: string): boolean =>
          wallets.some((wallet) => wallet.id === id);
        if (!exists(from.value)) from.setValue(wallets[0]?.id ?? "");
        if (!exists(to.value)) to.setValue(wallets[0]?.id ?? "");
        if (wallets.length > 1 && to.value === wallets[0]?.id)
          to.setValue(wallets[1]?.id ?? "");
      });
    });
  }

  protected async transfer(): Promise<void> {
    this.transferError.set("");
    const { from, to, amount } = this.transferForm.getRawValue();
    const amountCents = eurosToCents(amount);
    if (!from || !to || amountCents === null) {
      this.transferError.set(
        "Elige dos carteras distintas e introduce un importe válido.",
      );
      return;
    }
    const result = await this.walletsService.transferBetweenWallets({
      fromWalletId: from,
      toWalletId: to,
      amountCents,
      date: getTodayIso(),
      note: "Traspaso",
    });
    if (!result.ok) this.transferError.set(result.error);
    else this.transferForm.controls.amount.setValue("");
  }
}
