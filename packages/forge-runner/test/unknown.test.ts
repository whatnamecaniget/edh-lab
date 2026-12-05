import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { unknownToForge } from "../src/unknown.ts";

const real = (file: string): string =>
  readFileSync(join(import.meta.dirname, "..", "fixtures", "real", file), "utf8");

describe("unknownToForge", () => {
  it("lists each card Forge could not find once, in first-seen order (real Forge 2.0.16 stderr)", () => {
    expect(unknownToForge(real("unknown-cards.stderr.txt"))).toEqual([
      "Not A Real Card",
      "Delver of Secrets // Insectile Aberration",
      "Brazen Borrower // Petty Theft",
    ]);
  });

  it("finds nothing in a game whose cards all resolved", () => {
    expect(unknownToForge(real("verbose.stderr.txt"))).toEqual([]);
    expect(unknownToForge(real("verbose.stdout.txt"))).toEqual([]);
  });

  it("reads names with quotes, commas and a set code", () => {
    const text = [
      'An unsupported card was requested: "Atraxa, Praetors\' Voice" from "null". ',
      "",
      "Forge could not find this card in the Database. Any chance you might have mistyped the card name?",
      'An unsupported card was requested: "Bad "Quoted" Name" from "ZZZ". ',
    ].join("\r\n");
    expect(unknownToForge(text)).toEqual(["Atraxa, Praetors' Voice", 'Bad "Quoted" Name']);
  });

  it("returns an empty list for empty text", () => {
    expect(unknownToForge("")).toEqual([]);
  });
});
