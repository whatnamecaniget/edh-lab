/**
 * T-182a: the effects fuzz (random legal play, every invariant after every step) with decks full of cards that
 * trigger on the newer engine events: discards, searches, tapping and untapping, tapping for mana, counters put,
 * Class levels and the monarch. EVENTS_FUZZ=<games> (default 2), ENGINE_FUZZ_TURNS=<turn cap>.
 */
import { describe, expect, it } from "vitest";
import type { GameSeatInput } from "../../../src/engine/index.ts";
import * as engine from "../../../src/engine/index.ts";
import { card } from "../corpus/helpers.ts";
import { playGame } from "../play.ts";

const GAMES = Number(process.env.EVENTS_FUZZ ?? 2);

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
    "Discards",
    "Meren of Clan Nel Toth",
    [
      "Liliana's Caress",
      "Megrim",
      "Waste Not",
      "Mind Rot",
      "Crypt Ghast",
      "Thorn of the Black Rose",
      "Demonic Tutor",
    ],
    ["Swamp", "Swamp", "Forest"],
  ),
  deck(
    "Lands",
    "Kodama of the East Tree",
    [
      "Rampant Growth",
      "Wild Growth",
      "Herd Baloth",
      "Battlegrowth",
      "Hardened Scales",
      "Krosan Tusker",
      "Evolving Wilds",
      "Fertile Ground",
      "Utopia Sprawl",
      "Zhur-Taa Druid",
      "Heartbeat of Spring",
      "Llanowar Elves",
    ],
    ["Forest"],
  ),
  deck(
    "Class",
    "Thrasios, Triton Hero",
    ["Wizard Class", "Fathom Mage", "Opt", "Battlegrowth", "Herd Baloth", "Rampant Growth", "Psychic Venom"],
    ["Island", "Forest"],
  ),
  deck(
    "Taps",
    "Sigarda, Host of Herons",
    [
      "Archivist of Oghma",
      "Chrome Companion",
      "Oreskos Sun Guide",
      "Selesnya Guildgate",
      "Rampant Growth",
      "Thorn of the Black Rose",
    ],
    ["Plains", "Forest"],
  ),
];

describe("engine fuzz with trigger-event decks (T-182a)", () => {
  it.each(Array.from({ length: GAMES }, (_, i) => i + 1))(
    "game %i: invariants hold, no deadlock, no engine error, no refused hint",
    async (seed) => {
      const g = await playGame(seed, "strict", engine.effectsRuntime, SEATS);
      expect(g.steps).toBeGreaterThan(0);
    },
    600_000,
  );
});
