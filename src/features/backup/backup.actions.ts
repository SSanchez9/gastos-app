import { getState, requireWritable } from "../../core/state";
import type { AppData, Result } from "../../core/types";
import * as repository from "../../firebase/repository";

/** Deja la nube igual que `next`. El documento debe venir ya validado con parseAppData. */
export async function replaceAllData(next: AppData): Promise<Result<null>> {
  const writable = requireWritable();
  if (!writable.ok) return writable;
  return repository.replaceAppData(writable.value, getState().data, next);
}
