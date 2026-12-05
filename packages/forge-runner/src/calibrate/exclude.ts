/**
 * Decks the calibration verdict leaves out because Forge cannot pilot them like goldfish does (T-086): the deck
 * is still played and its own rows shown, marked "harness-excluded", but it is not pooled. Keyed by a commander's
 * Forge name (`forgeName`). Each entry has the evidence in docs/forge-notes.md ("Calibration runs").
 */
export interface HarnessExclusion {
  /** A commander's name as Forge prints it. */
  commander: string;
  /** Why, in one plain sentence part (shown in the report). */
  reason: string;
}

export const HARNESS_EXCLUSIONS: readonly HarnessExclusion[] = [
  {
    // Run 47560912426: cast in 3 of 40 games (own turns 10, 11, 19), each right after a creature card reached
    // the graveyard. Forge's AiController.checkETBEffects asks doTrigger(mandatory = false) for the enter
    // trigger ("return target creature card from your graveyard"), which says no without a target (CR 603.3d).
    commander: "Anti-Venom, Horrifying Healer",
    reason:
      "Forge's AI casts it only with a creature card in its graveyard, as its enter trigger needs a target; " +
      "games against idle decks seldom give one",
  },
];

/** The exclusion reason of a deck with these commanders (Forge names), or null when it is calibrated. */
export function harnessExclusion(commanders: readonly string[]): string | null {
  for (const x of HARNESS_EXCLUSIONS) if (commanders.includes(x.commander)) return x.reason;
  return null;
}
