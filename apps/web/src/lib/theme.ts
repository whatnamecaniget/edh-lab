import { writable } from "svelte/store";

export type Theme = "dark" | "light";

export const THEME_KEY = "edh-theme";
export const DEFAULT_THEME: Theme = "dark";

type ReadableStorage = Pick<Storage, "getItem">;
type WritableStorage = Pick<Storage, "setItem">;
type ThemeRoot = { dataset: Record<string, string | undefined> };

export function parseTheme(value: unknown): Theme | null {
  return value === "dark" || value === "light" ? value : null;
}

export function nextTheme(theme: Theme): Theme {
  return theme === "dark" ? "light" : "dark";
}

/** Read the saved theme. Storage can be missing or throw (private mode, blocked cookies). */
export function readTheme(storage?: ReadableStorage): Theme {
  try {
    return parseTheme(storage?.getItem(THEME_KEY)) ?? DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

export function writeTheme(theme: Theme, storage?: WritableStorage): boolean {
  try {
    storage?.setItem(THEME_KEY, theme);
    return storage !== undefined;
  } catch {
    return false;
  }
}

export function safeLocalStorage(): Storage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

export const theme = writable<Theme>(DEFAULT_THEME);

function currentRoot(): ThemeRoot | undefined {
  return typeof document === "undefined" ? undefined : document.documentElement;
}

/** Load the saved theme into the store and the document. Call once on the client. */
export function initTheme(storage: Storage | undefined = safeLocalStorage(), root = currentRoot()): Theme {
  const t = readTheme(storage);
  if (root) root.dataset.theme = t;
  theme.set(t);
  return t;
}

export function setTheme(
  t: Theme,
  storage: Storage | undefined = safeLocalStorage(),
  root = currentRoot(),
): Theme {
  if (root) root.dataset.theme = t;
  theme.set(t);
  writeTheme(t, storage);
  return t;
}

export function toggleTheme(
  current: Theme,
  storage: Storage | undefined = safeLocalStorage(),
  root = currentRoot(),
): Theme {
  return setTheme(nextTheme(current), storage, root);
}
