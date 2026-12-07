/**
 * localStorage for the onboarding flags. Storage can be missing or throw (private mode, blocked cookies); the
 * flags are then simply not kept.
 */
import { safeLocalStorage } from "../theme";

type Reader = Pick<Storage, "getItem">;
type Writer = Pick<Storage, "setItem">;
type Remover = Pick<Storage, "removeItem">;

export function readStored(key: string, storage: Reader | undefined = safeLocalStorage()): string | null {
  try {
    return storage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

export function writeStored(
  key: string,
  value: string,
  storage: Writer | undefined = safeLocalStorage(),
): void {
  try {
    storage?.setItem(key, value);
  } catch {
    // Not kept.
  }
}

export function removeStored(key: string, storage: Remover | undefined = safeLocalStorage()): void {
  try {
    storage?.removeItem(key);
  } catch {
    // Nothing was kept.
  }
}
