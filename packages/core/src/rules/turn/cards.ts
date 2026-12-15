/**
 * Reads casting timing from real card data: which faces can be cast or played, and at what speed
 * (CR 304.1, 305.1, 307.1, 702.8a, 709.3, 712.8, 712.9, 716.3).
 */
import type { CardFace, CompactCard } from "../../card.ts";
import { cardFaces, rulesLines } from "../../card-helpers.ts";
import { malformed } from "./errors.ts";
import type { Speed } from "./types.ts";
import { isRecord } from "./validate.ts";

export interface FaceSpeed {
  readonly face: string;
  /** "land" = played as a special action (CR 305.1), never cast. */
  readonly speed: Speed | "land";
  /** The card can be cast "as though it had flash" under a condition the engine must check (manual if unknown). */
  readonly conditionalFlash: boolean;
}

/** Layouts where each face can be chosen when casting or playing the card (split, MDFC, adventure, omen, prepare). */
const EVERY_FACE = new Set(["split", "modal_dfc", "adventure", "prepare"]);

/** CR 702.8a: whether a face has the flash keyword itself (a keyword line, not "Flashback", not "have flash"). */
export function faceHasFlash(text: string): boolean {
  if (typeof text !== "string") malformed("text must be a string");
  return rulesLines(text).some((line) =>
    line
      .split(/[,;]/)
      .map((t) => t.trim().toLowerCase())
      .includes("flash"),
  );
}

function faceSpeed(face: CardFace): FaceSpeed {
  const conditionalFlash = /cast this (?:spell|card) as though it had flash/i.test(face.text);
  let speed: FaceSpeed["speed"] = "sorcery";
  if (/\bLand\b/.test(face.type)) speed = "land";
  else if (/\bInstant\b/.test(face.type) || faceHasFlash(face.text)) speed = "instant";
  return { face: face.name, speed, conditionalFlash };
}

/**
 * The faces of a card that can be cast or played from hand, each with its timing. Transforming, flip and meld
 * cards are cast front face up (CR 712.8); split halves, MDFC faces and adventures are chosen (CR 709.3,
 * 712.8b, 712.9, 716.3).
 */
export function castSpeedsOf(card: CompactCard): FaceSpeed[] {
  checkCard(card);
  const faces = cardFaces(card);
  const castable = EVERY_FACE.has(card.layout) ? faces : faces.slice(0, 1);
  return castable.map(faceSpeed);
}

const isFace = (f: unknown): boolean =>
  isRecord(f) && typeof f.name === "string" && typeof f.type === "string" && typeof f.text === "string";

/** Enough of the CompactCard shape for timing (name, layout, type, text, faces). */
function checkCard(card: unknown): asserts card is CompactCard {
  if (!isRecord(card) || !isFace(card) || typeof card.layout !== "string" || typeof card.mc !== "string")
    malformed("not a card");
  if (card.faces !== undefined && !(Array.isArray(card.faces) && card.faces.every(isFace)))
    malformed("card faces have the wrong shape");
}
