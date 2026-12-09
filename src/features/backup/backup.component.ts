import type { ElementRef } from "@angular/core";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
  viewChild,
} from "@angular/core";
import { RouterLink } from "@angular/router";
import { getCategories } from "../../core/categories";
import { MAX_IMPORT_BYTES } from "../../core/config";
import { clearLegacyData, loadLegacyData } from "../../core/storage";
import { StoreService } from "../../core/store.service";
import type { AppData } from "../../core/types";
import { BlobComponent } from "../../shared/blob.component";
import { formatDate, getTodayIso } from "../../shared/format";
import { IconComponent } from "../../shared/icon.component";
import { plural } from "../../shared/ui";
import { ExpenseDialogService } from "../movements/expense-dialog.service";
import { BackupService } from "./backup.service";
import {
  buildFileName,
  describeReplacement,
  expensesToCsv,
  mergeAppData,
  parseBackupText,
  serializeAppData,
  summarizeData,
} from "./io";
import type { DataSummary, MergeReport } from "./io";

type ImportSource = "file" | "legacy";

function describeCounts(summary: DataSummary): string {
  const expenses = plural(summary.expenseCount, "gasto", "gastos");
  const incomes = plural(summary.incomeMonthCount, "sueldo", "sueldos");
  return `${expenses} y ${incomes}`;
}

function describeRange(summary: DataSummary): string {
  if (summary.firstDate === null || summary.lastDate === null) return "";
  return ` (del ${formatDate(summary.firstDate)} al ${formatDate(summary.lastDate)})`;
}

function describeMerge(report: MergeReport): string {
  const parts: string[] = [];
  if (report.addedExpenses > 0)
    parts.push(plural(report.addedExpenses, "gasto nuevo", "gastos nuevos"));
  if (report.updatedExpenses > 0)
    parts.push(
      plural(report.updatedExpenses, "gasto actualizado", "gastos actualizados"),
    );
  if (report.addedIncomes > 0)
    parts.push(plural(report.addedIncomes, "sueldo nuevo", "sueldos nuevos"));

  let text =
    parts.length === 0
      ? "Combinar: no cambiaría ningún dato"
      : `Combinar: ${parts.join(", ")}`;
  if (report.conflictingIncomes > 0) {
    text += `. En ${plural(report.conflictingIncomes, "mes", "meses")} el sueldo difiere: se conserva el actual`;
  }
  return `${text}.`;
}

function downloadFile(fileName: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Pantalla Copias de seguridad: exportar e importar JSON y CSV. */
@Component({
  selector: "section[appBackup]",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, IconComponent, BlobComponent],
  host: { class: "app-screen", "aria-labelledby": "data-title" },
  templateUrl: "./backup.component.html",
})
export class BackupComponent {
  private readonly store = inject(StoreService);
  private readonly backupService = inject(BackupService);
  private readonly expenseDialog = inject(ExpenseDialogService);
  private readonly importDialog =
    viewChild.required<ElementRef<HTMLDialogElement>>("importDialog");

  protected readonly status = signal({ message: "", error: false });
  protected readonly summaryLines = signal<string[]>([]);
  protected readonly busy = signal(false);

  /** Datos a la espera de que el usuario elija combinar o reemplazar. */
  private pendingImport: AppData | null = null;
  private pendingSource: ImportSource = "file";

  /** Datos que versiones anteriores guardaron en este navegador. */
  protected readonly legacyData = signal<AppData | null>(loadLegacyData());
  protected readonly legacyText = computed(() => {
    const legacy = this.legacyData();
    return legacy === null
      ? ""
      : `Este navegador tiene datos guardados de una versión anterior: ${describeCounts(summarizeData(legacy))}. Súbelos a la nube para verlos en todos tus dispositivos.`;
  });

  private showStatus(message: string, error = false): void {
    this.status.set({ message, error });
  }

  /** Comprueba que los datos de la nube ya están cargados. */
  private ensureDataReady(): boolean {
    if (this.store.ready()) return true;
    this.showStatus("Espera a que terminen de cargar tus datos.", true);
    return false;
  }

  // ---------- Exportar ----------

  protected exportJson(): void {
    if (!this.ensureDataReady()) return;
    const data = this.store.data();
    downloadFile(
      buildFileName("copia", "json", getTodayIso()),
      serializeAppData(data),
      "application/json",
    );
    this.showStatus(`Copia exportada: ${describeCounts(summarizeData(data))}.`);
  }

  protected exportCsv(): void {
    if (!this.ensureDataReady()) return;
    const data = this.store.data();
    if (data.expenses.length === 0) {
      this.showStatus("No hay gastos que exportar.", true);
      return;
    }
    downloadFile(
      buildFileName("gastos", "csv", getTodayIso()),
      expensesToCsv(data.expenses, getCategories(data)),
      "text/csv;charset=utf-8",
    );
    this.showStatus(
      `Exportados ${plural(data.expenses.length, "gasto", "gastos")} a CSV.`,
    );
  }

  // ---------- Importar ----------

  protected async onFileSelected(input: HTMLInputElement): Promise<void> {
    const file = input.files?.item(0) ?? null;
    // Se vacía el selector para poder elegir el mismo archivo otra vez.
    input.value = "";
    if (file === null) return;
    if (!this.ensureDataReady()) return;

    if (file.size > MAX_IMPORT_BYTES) {
      this.showStatus("El archivo es demasiado grande (máximo 5 MB).", true);
      return;
    }

    let text: string;
    try {
      text = await file.text();
    } catch {
      this.showStatus("No se pudo leer el archivo.", true);
      return;
    }

    const parsed = parseBackupText(text);
    if (!parsed.ok) {
      this.showStatus(parsed.error, true);
      return;
    }

    this.showStatus("");
    this.openImportDialog(parsed.value, "file");
  }

  protected importLegacy(): void {
    const legacy = this.legacyData();
    if (legacy === null || !this.ensureDataReady()) return;
    this.openImportDialog(legacy, "legacy");
  }

  private openImportDialog(incoming: AppData, source: ImportSource): void {
    const current = this.store.data();
    const incomingInfo = summarizeData(incoming);
    const currentInfo = summarizeData(current);
    const { report } = mergeAppData(current, incoming);
    const replacement = describeReplacement(current, incoming);
    const sourceLabel = source === "legacy" ? "Datos de este navegador" : "Archivo";

    const lines = [
      `${sourceLabel}: ${describeCounts(incomingInfo)}${describeRange(incomingInfo)}.`,
      `Tus datos actuales en la nube: ${describeCounts(currentInfo)}.`,
      describeMerge(report),
      `Reemplazar: se eliminarán ${plural(replacement.removedExpenses, "gasto", "gastos")}, ${plural(replacement.removedIncomes, "sueldo", "sueldos")}, ${plural(replacement.removedGoals ?? 0, "meta", "metas")}, ${plural(replacement.removedRecurring ?? 0, "gasto fijo", "gastos fijos")}, ${plural(replacement.removedWallets ?? 0, "cartera", "carteras")} y ${plural(replacement.removedTransfers ?? 0, "traspaso", "traspasos")} de la nube que no estén en estos datos.`,
    ];
    if (replacement.removesSavingsBase)
      lines.push(
        "Reemplazar también borra tu ahorro inicial y sus entradas y salidas: la copia no los tiene.",
      );
    else if (replacement.removedSavingsAdjustments)
      lines.push(
        `Reemplazar también borra ${plural(replacement.removedSavingsAdjustments, "entrada o salida", "entradas y salidas")} del ahorro.`,
      );
    this.summaryLines.set(lines);

    this.pendingImport = incoming;
    this.pendingSource = source;
    this.importDialog().nativeElement.showModal();
  }

  protected async applyImport(mode: "merge" | "replace"): Promise<void> {
    const incoming = this.pendingImport;
    if (incoming === null) return;
    const source = this.pendingSource;
    const current = this.store.data();

    let next: AppData;
    let message: string;
    if (mode === "merge") {
      const { data, report } = mergeAppData(current, incoming);
      next = data;
      message = `Copia combinada: ${plural(report.addedExpenses, "gasto añadido", "gastos añadidos")} y ${plural(report.updatedExpenses, "actualizado", "actualizados")}.`;
    } else {
      next = incoming;
      message = `Datos reemplazados: ${describeCounts(summarizeData(incoming))}.`;
    }

    this.busy.set(true);
    const result = await this.backupService.replaceAllData(next);
    this.busy.set(false);

    this.pendingImport = null;
    this.importDialog().nativeElement.close();

    if (!result.ok) {
      this.showStatus(result.error, true);
      return;
    }

    if (mode === "replace") {
      const lastMonth = summarizeData(incoming).lastMonth;
      if (lastMonth !== null) this.store.setSelectedMonth(lastMonth);
    }
    // Si estabas editando un gasto que ya no existe tras importar, se cancela la edición.
    this.expenseDialog.cancelEditingIfAny();
    this.showStatus(message);
    if (source === "legacy") this.offerClearLegacy();
  }

  /** También se dispara al cerrar con la tecla Escape. */
  protected onImportDialogClose(): void {
    this.pendingImport = null;
  }

  private offerClearLegacy(): void {
    const accepted = window.confirm(
      "Los datos ya están en la nube. ¿Quieres borrar la copia antigua guardada en este navegador?",
    );
    if (accepted) clearLegacyData();
    this.legacyData.set(loadLegacyData());
  }
}
