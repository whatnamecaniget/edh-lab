import { readFileSync } from "node:fs";
import { join } from "node:path";

export const FIXTURES = join(import.meta.dirname, "..", "..", "fixtures", "real");

export const real = (file: string): string => readFileSync(join(FIXTURES, file), "utf8");

/** stdout followed by stderr, as the Actions step hands them to the parser. */
export const run = (name: string): string => `${real(`${name}.stdout.txt`)}\n${real(`${name}.stderr.txt`)}`;

/** Every real capture in fixtures/real (stdout + stderr pairs). */
export const RUNS = [
  "verbose",
  "verbose-seat3",
  "verbose-two-clock",
  "timeout",
  "quiet",
  "quiet-clock",
  "unknown-cards",
] as const;

/** Captures with the full game log (no `-q`). */
export const VERBOSE_RUNS = ["verbose", "verbose-seat3", "verbose-two-clock", "timeout"] as const;

/** `-n` of each capture (fixtures/README.md). */
export const GAMES: Record<(typeof RUNS)[number], number> = {
  verbose: 1,
  "verbose-seat3": 1,
  "verbose-two-clock": 2,
  timeout: 1,
  quiet: 3,
  "quiet-clock": 4,
  "unknown-cards": 1,
};

export const SEATS = [
  "Fixture 1 Y'shtola, Night's Blessed",
  "Fixture 2 Krenko, Mob Boss",
  "Fixture 3 Tifa Lockhart",
  "Fixture 4 Edgar Markov",
];

/** The fixture decks' commanders (fixtures/real/decks/1-4-*.dck, `[Commander]`). */
export const COMMANDERS = [
  ["Y'shtola, Night's Blessed"],
  ["Krenko, Mob Boss"],
  ["Tifa Lockhart"],
  ["Edgar Markov"],
];
