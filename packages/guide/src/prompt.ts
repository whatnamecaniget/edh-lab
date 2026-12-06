/**
 * Prompts for the guide writer. The prompt carries everything the model may use (it has no tools): the deck
 * list with Oracle text, the header values the checker demands (commanders, colour identity, card count),
 * the goldfish numbers and, when there are any, the deck's Forge matchup report. A retry repeats the prompt
 * and adds the rejected answer and the checker's problems, one per line.
 */
import { type CommanderDeckInput, GUIDE_SCHEMA_VERSION } from "@edh-lab/core";
import type { DeckFacts } from "./deck.ts";
import type { GoldfishSummary } from "./goldfish.ts";
import type { MatchupSummary } from "./matchup.ts";
import { type PolicyFacts, policyPromptLines } from "./policy.ts";

export const SYSTEM_PROMPT =
  "You write play guides for Magic: The Gathering Commander decks. You answer with exactly one JSON object " +
  "that follows the shape you are given: no prose before or after it, no code fence. Plain, short sentences.";

export interface PromptInput {
  deckName: string;
  facts: DeckFacts;
  input: CommanderDeckInput;
  goldfish: GoldfishSummary | null;
  matchup: MatchupSummary | null;
  /** Tuned goldfish policy for this deck (T-116); null or left out: no policy section. */
  policy?: PolicyFacts | null;
  /** Lines of the owner's list that could not be matched to a card (left out of the deck list). */
  unmatched?: readonly { name: string; qty: number }[];
}

/** Longest previous answer repeated in a retry prompt. */
export const MAX_ECHO_CHARS = 30_000;

const oneLine = (s: string): string => s.replace(/\s*\n+\s*/g, " / ").trim();

function cardLine(qty: number, c: CommanderDeckInput["commanders"][number]): string {
  const parts = [`${qty} ${c.name}`, c.mc || "no mana cost", c.type];
  if (c.text) parts.push(oneLine(c.text));
  return parts.join(" | ");
}

/** Says the list is incomplete, so the guide does not claim a full deck or name the missing cards. */
function unmatchedNote(unmatched: readonly { name: string; qty: number }[]): string[] {
  const n = unmatched.reduce((s, u) => s + u.qty, 0);
  if (n === 0) return [];
  return [
    "",
    `Note: ${n} card(s) of the owner's list could not be matched to card data and are left out of the list ` +
      "above. Do not name them and do not describe the deck as a full 100-card deck.",
  ];
}

export function buildPrompt(p: PromptInput): string {
  const { facts, input } = p;
  const header = [
    "{",
    `  "schema": ${GUIDE_SCHEMA_VERSION},`,
    `  "commanders": [${facts.commanders.map((n) => JSON.stringify(n)).join(", ")}],`,
    `  "colourIdentity": ${JSON.stringify(facts.colourIdentity)},`,
    `  "cardCount": ${facts.cardCount},`,
  ];
  const deckList = [
    ...input.commanders.map((c) => `${cardLine(1, c)} | COMMANDER`),
    ...(input.companion ? [`${cardLine(1, input.companion)} | COMPANION (outside the deck)`] : []),
    ...[...input.cards]
      .sort((a, b) => a.card.name.localeCompare(b.card.name))
      .map((e) => cardLine(e.qty, e.card)),
  ];
  return [
    `Write a play guide for the Commander deck "${p.deckName}".`,
    "",
    "## Answer shape",
    "One JSON object. Copy these first four fields exactly as given (they are checked against the deck):",
    ...header,
    '  "planSummary": [{ "heading"?: string, "text": string }],   // 1-3 paragraphs: how the deck wins',
    '  "openingHands": [{ "heading"?: string, "text": string }],  // 2-3 paragraphs: hands to keep',
    '  "mulligan": [{ "heading"?: string, "text": string }],      // 2-3 paragraphs: hands to send back',
    '  "turnByTurn": [{ "turn": number, "text": string }],        // turns 1 to 6, turn is a whole number >= 1',
    '  "combos": [{ "heading"?: string, "text": string }],        // the deck\'s combos and synergies; [] if none',
    '  "matchups": [{ "opponent": string, "text": string }],      // 2-5 notes, one per opponent deck or archetype',
    '  "mistakes": [{ "heading"?: string, "text": string }]       // 3-5 common mistakes to avoid',
    "}",
    "",
    "## Rules",
    "- Write every card name as [[Card Name]], spelt exactly as in the deck list below.",
    "- Only name cards from the deck list. The one exception: matchup notes may name other real cards an opponent plays.",
    "- Do not state the number of cards in the deck or its number of colours unless it matches the header above.",
    "- Every text is non-empty. Base advice on the cards' Oracle text and the numbers below; do not invent numbers.",
    "",
    `## Deck list (${facts.cardCount} cards: quantity name | mana cost | type | Oracle text)`,
    ...deckList,
    ...unmatchedNote(p.unmatched ?? []),
    "",
    p.goldfish
      ? `## Goldfish (${p.goldfish.games} games of the deck alone, 10 turns)`
      : "## Goldfish\nNo goldfish numbers for this deck.",
    ...(p.goldfish?.lines ?? []),
    "",
    p.matchup
      ? `## Forge results (${p.matchup.date}, 4-player games of AI against AI)`
      : "## Forge results\nNo Forge results for this deck yet: write general matchup notes for common archetypes.",
    ...(p.matchup?.lines ?? []),
    ...policyPromptLines(p.policy ?? null),
  ].join("\n");
}

export function retryPrompt(base: string, previous: string, problems: readonly string[]): string {
  const echo =
    previous.length > MAX_ECHO_CHARS ? `${previous.slice(0, MAX_ECHO_CHARS)}\n[... cut]` : previous;
  return [
    base,
    "",
    "## Your previous answer was rejected",
    echo,
    "",
    "## Problems to fix (every one)",
    ...problems.map((p) => `- ${p}`),
    "",
    "Answer again with the whole corrected guide as one JSON object.",
  ].join("\n");
}
