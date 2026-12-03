/**
 * Colour identity (CR 903.4). Scryfall's `ci` is the source of truth in production; this computes the
 * same value from a card's characteristics so the rules can be tested and data can be cross-checked.
 */
import type { ColourString, CompactCard } from "./card.ts";
import {
	basicLandTypeColours,
	cardFaces,
	stripReminderText,
} from "./card-helpers.ts";

export const COLOUR_ORDER = ["W", "U", "B", "R", "G"] as const;
export type Colour = (typeof COLOUR_ORDER)[number];

const isColour = (s: string): s is Colour =>
	(COLOUR_ORDER as readonly string[]).includes(s);

/**
 * Normalises colours to a WUBRG-ordered string without duplicates (CR 105.1 order).
 * Accepts a string ("gwu") or a list (["G", "W"]); anything that is not W/U/B/R/G is dropped.
 */
export function normaliseColours(
	input: string | readonly string[],
): ColourString {
	const letters = new Set(
		(typeof input === "string" ? input : input.join(""))
			.toUpperCase()
			.split(""),
	);
	return COLOUR_ORDER.filter((c) => letters.has(c)).join("");
}

/** True if every colour in `inner` is also in `outer` (CR 903.5c). */
export function isSubsetIdentity(
	inner: ColourString,
	outer: ColourString,
): boolean {
	const o = new Set(normaliseColours(outer));
	return [...normaliseColours(inner)].every((c) => o.has(c));
}

/**
 * Colours of the mana symbols in a string: {W}, hybrid {W/U}, Phyrexian {W/P}, Phyrexian hybrid {G/U/P},
 * monocoloured hybrid {2/W}. Generic, {X}, {C} and {S} add nothing (CR 903.4, 107.4).
 */
export function manaSymbolColours(text: string): ColourString {
	let out = "";
	for (const m of text.matchAll(/\{([^}]+)\}/g)) {
		for (const part of (m[1] ?? "").toUpperCase().split("/")) {
			if (isColour(part)) out += part;
		}
	}
	return normaliseColours(out);
}

/** Characteristic-defining abilities that set colour (CR 604.3), e.g. "Transguild Courier is all colors." */
function cdaColours(rulesText: string): ColourString {
	return /\bis all colou?rs\b/i.test(rulesText) ? "WUBRG" : "";
}

/**
 * Colour identity per CR 903.4: mana symbols in the mana cost and rules text of every face (903.4d: back
 * faces count), colour indicators and colour-defining CDAs; reminder text is ignored (903.4c).
 * Basic land types also count, to match Scryfall's `ci` (Bayou is BG, Forest is G). Strictly, CR 903.4 does
 * not count them (Bayou's only text is reminder text), but CR 903.5d bars such lands from the same decks, so
 * deck legality is unchanged; the validator reports those lands once, under 903.5d.
 * Pass `{ basicLandTypes: false }` for the strict CR 903.4 value.
 */
export function computeColourIdentity(
	card: CompactCard,
	options: { basicLandTypes?: boolean } = {},
): ColourString {
	let colours =
		manaSymbolColours(card.mc) +
		(card.ind ?? "") +
		(options.basicLandTypes === false ? "" : basicLandTypeColours(card));
	for (const face of cardFaces(card)) {
		const rules = stripReminderText(face.text);
		colours +=
			manaSymbolColours(face.mc) +
			manaSymbolColours(rules) +
			(face.ind ?? "") +
			cdaColours(rules);
	}
	return normaliseColours(colours);
}
