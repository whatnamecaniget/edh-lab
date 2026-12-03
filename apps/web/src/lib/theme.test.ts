import { get } from "svelte/store";
import { describe, expect, it } from "vitest";
import {
  initTheme,
  nextTheme,
  parseTheme,
  readTheme,
  THEME_KEY,
  theme,
  toggleTheme,
  writeTheme,
} from "./theme";

function fakeStorage(initial: Record<string, string> = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: (k: string) => data[k] ?? null,
    setItem: (k: string, v: string) => {
      data[k] = v;
    },
  } as unknown as Storage & { data: Record<string, string> };
}

const throwing = {
  getItem: () => {
    throw new Error("blocked");
  },
  setItem: () => {
    throw new Error("blocked");
  },
} as unknown as Storage;

describe("theme", () => {
  it("parses only known themes", () => {
    expect(parseTheme("light")).toBe("light");
    expect(parseTheme("dark")).toBe("dark");
    expect(parseTheme("sepia")).toBeNull();
    expect(parseTheme(null)).toBeNull();
  });

  it("defaults to dark when nothing is stored", () => {
    expect(readTheme(fakeStorage())).toBe("dark");
    expect(readTheme(undefined)).toBe("dark");
  });

  it("reads a stored value and ignores junk", () => {
    expect(readTheme(fakeStorage({ [THEME_KEY]: "light" }))).toBe("light");
    expect(readTheme(fakeStorage({ [THEME_KEY]: "neon" }))).toBe("dark");
  });

  it("survives storage that throws", () => {
    expect(readTheme(throwing)).toBe("dark");
    expect(writeTheme("light", throwing)).toBe(false);
  });

  it("flips between themes", () => {
    expect(nextTheme("dark")).toBe("light");
    expect(nextTheme("light")).toBe("dark");
  });

  it("toggle updates root, store and storage", () => {
    const storage = fakeStorage();
    const root = { dataset: {} as Record<string, string | undefined> };
    initTheme(storage, root);
    expect(root.dataset.theme).toBe("dark");
    const next = toggleTheme(get(theme), storage, root);
    expect(next).toBe("light");
    expect(root.dataset.theme).toBe("light");
    expect(get(theme)).toBe("light");
    expect(storage.data[THEME_KEY]).toBe("light");
  });

  it("toggle still works when storage is unavailable", () => {
    const root = { dataset: {} as Record<string, string | undefined> };
    expect(toggleTheme("dark", throwing, root)).toBe("light");
    expect(root.dataset.theme).toBe("light");
  });
});
