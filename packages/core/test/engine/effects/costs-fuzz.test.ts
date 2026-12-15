/**
 * T-182b: the effects fuzz (random legal play, every invariant after every step) with decks full of alternative
 * costs (evoke, overload, Force of Will, free with a commander), convoke and delve, copies of spells (storm, Fork,
 * Twincast) and additional combat phases. COSTS_FUZZ=<games> (default 2), ENGINE_FUZZ_TURNS=<turn cap>.
 */
import { describe, expect, it } from "vitest";
import type { GameSeatInput } from "../../../src/engine/index.ts";
import * as engine from "../../../src/engine/index.ts";
import { card } from "../corpus/helpers.ts";
import { playGame } from "../play.ts";

const GAMES = Number(process.env.COSTS_FUZZ ?? 2);

function deck(
  name: string,
  commander: string,
  cards: readonly string[],
  basics: readonly string[],
): GameSeatInput {
  const list: string[] = [];
  for (const c of cards) list.push(c, c, c, c);
  for (let i = 0; list.length < 99; i++) list.push(basics[i % basics.length] as string);
  return { name, commanders: [{ card: card(commander) }], cards: list.map((n) => ({ card: card(n) })) };
}

const SEATS: readonly GameSeatInput[] = [
  deck(
    "Copies",
    "Kraum, Ludevic's Opus",
    [
      "Lightning Bolt",
      "Shock",
      "Twincast",
      "Reverberate",
      "Fork",
      "Grapeshot",
      "Dualcaster Mage",
      "Empty the Warrens",
    ],
    ["Island", "Mountain"],
  ),
  deck(
    "Free spells",
    "Thrasios, Triton Hero",
    [
      "Force of Will",
      "Fierce Guardianship",
      "Mulldrifter",
      "Cyclonic Rift",
      "Treasure Cruise",
      "Brainstorm",
      "Counterspell",
      "Misdirection",
    ],
    ["Island", "Forest"],
  ),
  deck(
    "Combat",
    "Krenko, Mob Boss",
    [
      "Relentless Assault",
      "Aggravated Assault",
      "Aurelia, the Warleader",
      "Raging Goblin",
      "Goblin Guide",
      "Stoke the Flames",
      "Deflecting Swat",
      "Vandalblast",
      "Seize the Day",
    ],
    ["Mountain", "Plains"],
  ),
  deck(
    "Delve",
    "Meren of Clan Nel Toth",
    [
      "Murderous Cut",
      "Shriekmaw",
      "Snuff Out",
      "Deadly Rollick",
      "Chord of Calling",
      "Llanowar Elves",
      "Elvish Mystic",
      "Grizzly Bears",
    ],
    ["Swamp", "Forest"],
  ),
];

describe("engine fuzz with alternative-cost, copy and extra-combat decks (T-182b)", () => {
  it.each(Array.from({ length: GAMES }, (_, i) => i + 1))(
    "game %i: invariants hold, no deadlock, no engine error, no refused hint",
    async (seed) => {
      const g = await playGame(seed, "strict", engine.effectsRuntime, SEATS);
      expect(g.steps).toBeGreaterThan(0);
    },
    600_000,
  );
});
