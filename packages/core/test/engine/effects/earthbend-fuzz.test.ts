/**
 * T-193: the effects fuzz (random legal play, every invariant after every step) with decks full of Earthbend,
 * Waterbend and Airbend cards and removal that kills or exiles earthbended lands (their return trigger).
 * EARTHBEND_FUZZ=<games> (default 2), ENGINE_FUZZ_TURNS=<turn cap>.
 */
import { describe, expect, it } from "vitest";
import type { GameSeatInput } from "../../../src/engine/index.ts";
import * as engine from "../../../src/engine/index.ts";
import { card } from "../corpus/helpers.ts";
import { playGame } from "../play.ts";

const GAMES = Number(process.env.EARTHBEND_FUZZ ?? 2);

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
    "Earth",
    "Kodama of the East Tree",
    [
      "Earthbending Lesson",
      "Badgermole Cub",
      "Toph, the Blind Bandit",
      "Dai Li Agents",
      "Rockalanche",
      "Cracked Earth Technique",
      "Earth Village Ruffians",
      "Solid Ground",
      "Ba Sing Se",
      "Hardened Scales",
    ],
    ["Forest", "Swamp"],
  ),
  deck(
    "Water",
    "Thrasios, Triton Hero",
    [
      "Ruthless Waterbender",
      "Geyser Leaper",
      "Giant Koi",
      "Katara, Seeking Revenge",
      "Airbending Lesson",
      "Grizzly Bears",
      "Sol Ring",
      "Unsummon",
    ],
    ["Island", "Plains"],
  ),
  deck(
    "Removal",
    "Meren of Clan Nel Toth",
    [
      "Murder",
      "Doom Blade",
      "Swords to Plowshares",
      "Llanowar Elves",
      "Badgermole",
      "Blood Artist",
      "Dryad Arbor",
    ],
    ["Swamp", "Forest", "Plains"],
  ),
  deck(
    "Metalbender",
    "Toph, the First Metalbender",
    [
      "Avatar Kyoshi, Earthbender",
      "Bumi, Unleashed",
      "Earthbender Ascension",
      "Toph, Earthbending Master",
      "Toph, Greatest Earthbender",
      "Sol Ring",
      "Aang, the Last Airbender",
      "Appa, Steadfast Guardian",
      "Aang, Swift Savior // Aang and La, Ocean's Fury",
      "Aang, at the Crossroads // Aang, Destined Savior",
      "Haru, Hidden Talent",
    ],
    ["Forest", "Mountain", "Plains", "Island"],
  ),
  deck(
    "Aang",
    "Kodama of the East Tree",
    ["Avatar Aang // Aang, Master of Elements", "Sandbenders' Storm", "Earthbending Lesson", "Wrath of God"],
    ["Forest", "Plains", "Island", "Mountain"],
  ),
];

const seen: Record<string, number> = {};

describe("engine fuzz with Earthbend, Waterbend and Airbend decks (T-193)", () => {
  it.each(Array.from({ length: GAMES }, (_, i) => i + 1))(
    "game %i: invariants hold, no deadlock, no engine error, no refused hint",
    async (seed) => {
      const g = await playGame(seed, "strict", engine.effectsRuntime, SEATS);
      expect(g.steps).toBeGreaterThan(0);
      for (const [k, n] of Object.entries(g.eventKinds)) seen[k] = (seen[k] ?? 0) + n;
    },
    600_000,
  );

  it("CR 701.66a: the games earthbended lands", () => {
    console.log(
      `earthbend fuzz: ${GAMES} games, ${seen.earthbend ?? 0} earthbends, ${seen.resolve ?? 0} resolutions`,
    );
    expect(seen.earthbend ?? 0).toBeGreaterThan(0);
  });
});
