/**
 * Per-deck Forge AI settings (T-110). A request deck may carry `ai: { profile?, mc? }`:
 * - `profile`: the name of an AI profile shipped with Forge (`res/ai/<name>.ai`), passed as `-a` (one name per
 *   player, in seat order; a seat without a profile gets DEFAULT_AI_PROFILE whenever any seat of the pod has one);
 * - `mc`: Forge's `-mc on|max|off` (Monte Carlo AI refinement, off by default in sim). It is one flag per Forge
 *   process, so a pod passes it when a seat asks for it, and two seats asking for different modes is an error.
 * A deck's arm key is core `deckKey` plus its AI tag (`armKey`), so one list under two AI settings is two arms; a
 * deck without `ai` keeps its plain `deckKey`.
 */
import { type DeckKeyInput, deckKey } from "@edh-lab/core";

export const MC_MODES = ["on", "max", "off"] as const;
export type McMode = (typeof MC_MODES)[number];

export interface AiSetting {
  /** AI profile name (`res/ai/<profile>.ai` in the Forge install), passed with `-a`. */
  profile?: string;
  /** Forge's `-mc` (Monte Carlo AI refinement). */
  mc?: McMode;
}

/** Profile given to the seats without one when a pod passes `-a` (Forge's own default profile name). */
export const DEFAULT_AI_PROFILE = "Default";

/** A profile name: a file name in `res/ai` without `.ai`; never starts with "-" (Forge reads that as a flag). */
const PROFILE_NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,39}$/;

export const isProfileName = (s: string): boolean => PROFILE_NAME.test(s) && !s.endsWith(".ai");

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * Checks an `ai` value; throws `<where> has no valid ai (…)`. Needs `profile` or `mc` (an empty setting would
 * be a second key for the plain deck) and nothing else.
 */
export function parseAi(v: unknown, where: string): AiSetting {
  const bad = (why: string): never => {
    throw new Error(`${where} has no valid ai (${why})`);
  };
  if (!isObj(v)) return bad("not an object");
  for (const k of Object.keys(v)) if (k !== "profile" && k !== "mc") bad(`unknown field ${k}`);
  if (v.profile === undefined && v.mc === undefined) bad("needs profile or mc");
  if (v.profile !== undefined && (typeof v.profile !== "string" || !isProfileName(v.profile))) {
    bad(
      `profile must be a Forge AI profile name such as "${DEFAULT_AI_PROFILE}", got ${JSON.stringify(v.profile)}`,
    );
  }
  if (v.mc !== undefined && !(MC_MODES as readonly unknown[]).includes(v.mc)) {
    bad(`mc must be "on", "max" or "off", got ${JSON.stringify(v.mc)}`);
  }
  return {
    ...(v.profile !== undefined ? { profile: v.profile as string } : {}),
    ...(v.mc !== undefined ? { mc: v.mc as McMode } : {}),
  };
}

/** `profile=Reckless,mc=on` (fixed order), "" for no setting. */
export function aiTag(ai: AiSetting | undefined): string {
  if (!ai) return "";
  return [
    ...(ai.profile !== undefined ? [`profile=${ai.profile}`] : []),
    ...(ai.mc !== undefined ? [`mc=${ai.mc}`] : []),
  ].join(",");
}

/** Short label for reports: "Reckless", "mc on", "Reckless + mc on", "none". */
export function aiLabel(ai: AiSetting | undefined): string {
  const parts = [...(ai?.profile ? [ai.profile] : []), ...(ai?.mc ? [`mc ${ai.mc}`] : [])];
  return parts.length > 0 ? parts.join(" + ") : "none";
}

/** Core `deckKey` of the list, plus `+ai:<tag>` when the deck has an AI setting. */
export function armKey(deck: DeckKeyInput & { ai?: AiSetting }): string {
  const tag = aiTag(deck.ai);
  const key = deckKey(deck);
  return tag === "" ? key : `${key}+ai:${tag}`;
}

/** What one Forge process gets: `-a` names by seat (when any seat has a profile) and `-mc` (when asked). */
export interface PodAi {
  profiles?: string[];
  mc?: McMode;
}

/** The `-a` / `-mc` of a pod from its seats' settings (undefined = none). Throws on two different mc modes. */
export function podAi(seats: readonly (AiSetting | undefined)[]): PodAi {
  const modes = [...new Set(seats.map((s) => s?.mc).filter((m): m is McMode => m !== undefined))];
  if (modes.length > 1) {
    throw new Error(
      `a pod cannot mix Monte Carlo modes (${modes.join(", ")}): -mc is one flag per Forge process`,
    );
  }
  const anyProfile = seats.some((s) => s?.profile !== undefined);
  return {
    ...(anyProfile ? { profiles: seats.map((s) => s?.profile ?? DEFAULT_AI_PROFILE) } : {}),
    ...(modes[0] !== undefined ? { mc: modes[0] } : {}),
  };
}

/** True when a pod's settings change Forge's command line. */
export const hasPodAi = (ai: PodAi): boolean => ai.profiles !== undefined || ai.mc !== undefined;

const BOM = 0xfeff;

/**
 * A Forge `.ai` profile file (Java properties: `key=value`, `key: value` or `key value`; `#` and `!` comments;
 * a trailing backslash continues the line). Returns the properties in file order; a repeated key keeps the last.
 */
export function parseAiProfile(text: string): Map<string, string> {
  const out = new Map<string, string>();
  const body = text.charCodeAt(0) === BOM ? text.slice(1) : text;
  const lines = body.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    let line = (lines[i] as string).trim();
    if (line === "" || line.startsWith("#") || line.startsWith("!")) continue;
    while (line.endsWith("\\") && i + 1 < lines.length) {
      line = line.slice(0, -1) + (lines[++i] as string).trim();
    }
    const m = /^([^=:\s]+)\s*[=:\s]\s*(.*)$/.exec(line);
    if (m) out.set(m[1] as string, (m[2] as string).trim());
    else out.set(line, "");
  }
  return out;
}

export interface ProfileTable {
  /** Profile names, sorted (DEFAULT_AI_PROFILE first when present). */
  profiles: string[];
  /** Every key any profile sets, sorted. */
  keys: string[];
  /** Keys whose value is not the same in every profile (a key a profile leaves out counts as different). */
  differing: string[];
  /** profile → key → value (absent when the profile does not set it). */
  values: Record<string, Record<string, string>>;
}

/** Compares the profiles' properties: which keys each sets and where they differ. */
export function profileTable(files: Readonly<Record<string, string>>): ProfileTable {
  const profiles = Object.keys(files).sort((a, b) =>
    a === DEFAULT_AI_PROFILE ? -1 : b === DEFAULT_AI_PROFILE ? 1 : a < b ? -1 : a > b ? 1 : 0,
  );
  const parsed = new Map(profiles.map((p) => [p, parseAiProfile(files[p] as string)]));
  const keys = [...new Set([...parsed.values()].flatMap((m) => [...m.keys()]))].sort();
  const differing = keys.filter(
    (k) => new Set(profiles.map((p) => JSON.stringify(parsed.get(p)?.get(k) ?? null))).size > 1,
  );
  const values: Record<string, Record<string, string>> = {};
  for (const p of profiles) {
    // Object.fromEntries keeps a key such as "__proto__" ordinary data.
    values[p] = Object.fromEntries(parsed.get(p) ?? []);
  }
  return { profiles, keys, differing, values };
}
