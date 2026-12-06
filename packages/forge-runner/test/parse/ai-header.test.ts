import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseHeader } from "../../src/parse/seats.ts";
import { parseSimOutput } from "../../src/parse/sim.ts";
import { podOutcome } from "../../src/run/pod.ts";

const real = (f: string): string => readFileSync(join(import.meta.dirname, "../../fixtures/real", f), "utf8");

/** Forge with -a: " [<profile>]" after each header entry (docs/forge-notes.md, Parser facts). */
const withSuffix = (text: string, profiles: string[]): string =>
  text.replace(
    /^(Ai\(1\)-.*?)( - \S+ games? of .*)$/m,
    (_, entries: string, rest: string) =>
      entries
        .split(/ vs (?=Ai\(\d+\)-)/)
        .map((p, i) => `${p} [${profiles[i]}]`)
        .join(" vs ") + rest,
  );

describe("sim header with -a profiles (T-110)", () => {
  const P = ["Default", "Reckless", "Default", "Default"];

  it("takes the profile suffix off each seat, only for the profiles the process was started with", () => {
    const line = "Ai(1)-A [Default] vs Ai(2)-B [x] [Reckless] - one game of Commander seed 3";
    expect(parseHeader(line, ["Default", "Reckless"])?.seats).toEqual(["A", "B [x]"]);
    // Without profiles (no -a) nothing is taken off: a deck name may end in brackets.
    expect(parseHeader(line)?.seats).toEqual(["A [Default]", "B [x] [Reckless]"]);
    // A bracket that is not the seat's profile stays.
    expect(
      parseHeader("Ai(1)-A [x] vs Ai(2)-B [Cautious] - one game of Commander", ["Default", "Reckless"])
        ?.seats,
    ).toEqual(["A [x]", "B [Cautious]"]);
    // A deck named after its own profile loses the suffix once.
    expect(
      parseHeader("Ai(1)-B [Reckless] [Reckless] vs Ai(2)-C [Default] - one game of Commander", [
        "Reckless",
        "Default",
      ])?.seats,
    ).toEqual(["B [Reckless]", "C"]);
  });

  it("reads the winner of a real game whose header has the suffixes; without the profiles it could not", () => {
    const text = withSuffix(real("verbose.stdout.txt"), P);
    const plain = parseSimOutput(real("verbose.stdout.txt")).games[0];
    const read = parseSimOutput(text, { aiProfiles: P }).games[0];
    expect(plain?.winner).not.toBeNull();
    expect(read).toMatchObject({ winner: plain?.winner, endReason: plain?.endReason, seats: plain?.seats });
    expect(parseSimOutput(text).games[0]).toMatchObject({ winner: null, endReason: "unknown" });
  });

  it("podOutcome passes the profiles to the parser", () => {
    const raw = {
      stdout: withSuffix(real("verbose.stdout.txt"), P),
      stderr: "",
      exitCode: 0,
      timedOut: false,
      ms: 1,
    };
    const pod = { id: "n-r0001", seats: ["a", "b", "c", "d"], seed: 1 };
    expect(podOutcome(raw, pod, 1, P).results[0]?.endReason).toBe("life");
    expect(podOutcome(raw, pod, 1).results[0]?.endReason).toBe("unknown");
  });

  it("a deck name ending in brackets keeps them when the pod has no -a", () => {
    const text =
      "Ai(1)-Me vs Ai(2)-B [x] - one game of Commander\n" +
      "Game Outcome: Turn 3\n" +
      "Game Outcome: Ai(1)-Me has lost because life total reached 0\n" +
      "Game Outcome: Ai(2)-B [x] has won because all opponents have lost\n" +
      "Game Result: Game 1 ended in 7 ms. Ai(2)-B [x] has won!\n";
    expect(parseSimOutput(text).games[0]).toMatchObject({ seats: ["Me", "B [x]"], winner: 1 });
    expect(parseSimOutput(text, { aiProfiles: ["Default", "Default"] }).games[0]).toMatchObject({
      winner: 1,
    });
  });
});
