import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Gauntlet, GauntletDeck, PodPlan } from "@edh-lab/core";
import type { ForgeCommand } from "../../src/run/pod.ts";

export const PINNED_JAR = "forge-gui-desktop-2.0.16-jar-with-dependencies.jar";
export const FAKE_SCRIPT = join(import.meta.dirname, "fake-forge.mjs");
/** Runs the fake Forge with node instead of java. */
export const FAKE: ForgeCommand = { exe: process.execPath, prefix: [FAKE_SCRIPT] };

const made: string[] = [];

/** A fresh temp dir, removed by `cleanTmp` (call it in afterAll). */
export function tmp(): string {
  const dir = mkdtempSync(join(tmpdir(), "forge-run-test-"));
  made.push(dir);
  return dir;
}

export function cleanTmp(): void {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
}

/** A fake install dir: just the pinned jar file (the fake Forge checks it is in its working directory). */
export function fakeForgeDir(root: string): string {
  const dir = join(root, "forge");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, PINNED_JAR), "");
  return dir;
}

export interface Behaviour {
  stdout?: string;
  /** Printed after `stdout`, for output no fixture has. */
  stdoutText?: string;
  stderr?: string;
  exit?: number;
  hangMs?: number;
  failTimes?: number;
  oomTimes?: number;
}

/** Writes the fake Forge's scenario and points $FAKE_FORGE at it (spawned processes inherit it). */
export function scenario(root: string, def: Behaviour, bySeed: Record<string, Behaviour> = {}): string {
  const state = join(root, "state");
  mkdirSync(state, { recursive: true });
  const file = join(root, "scenario.json");
  writeFileSync(file, JSON.stringify({ state, default: def, bySeed }));
  process.env.FAKE_FORGE = file;
  return state;
}

export const deck = (id: string, extra: { name: string; oid?: string }[] = []): GauntletDeck => ({
  id,
  name: `Deck ${id}`,
  legal: true,
  bracket: 2,
  power: 5,
  commanders: [{ oid: `cmd-${id}`, name: `Commander ${id}` }],
  cards: [
    ...extra.map((c) => ({ oid: c.oid ?? `oid-${c.name}`, name: c.name, qty: 1 })),
    { oid: "forest", name: "Forest", qty: 99 - extra.length },
  ],
  unmatched: [],
});

export const gauntlet = (decks: GauntletDeck[]): Gauntlet => ({
  app: "edh-lab",
  kind: "gauntlet",
  schema: 1,
  exportedAt: "2026-12-05T00:00:00.000Z",
  decks,
});

export const pod = (id: string, seats: string[], seed: number): PodPlan => ({ id, seats, seed });
