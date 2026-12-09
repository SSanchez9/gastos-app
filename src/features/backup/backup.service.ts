import { Injectable, inject } from "@angular/core";
import { StoreService } from "../../core/store.service";
import type { AppData, Result } from "../../core/types";
import { RepositoryService } from "../../firebase/repository.service";

/** Escrituras de Copias de seguridad: reemplazar todos los datos. */
@Injectable({ providedIn: "root" })
export class BackupService {
  private readonly store = inject(StoreService);
  private readonly repository = inject(RepositoryService);

  /** Deja la nube igual que `next`. El documento debe venir ya validado con parseAppData. */
  async replaceAllData(next: AppData): Promise<Result<null>> {
    const writable = this.store.requireWritable();
    if (!writable.ok) return writable;
    return this.repository.replaceAppData(writable.value, this.store.state().data, next);
  }
}
