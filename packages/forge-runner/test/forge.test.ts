import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_XMX, findForgeJar, OOM_RETRY_XMX, PROFILE_PROPERTIES, simArgs } from "../src/forge.ts";

const version = JSON.parse(readFileSync(join(import.meta.dirname, "..", "forge-version.json"), "utf8")) as {
  version: string;
  jar: string;
  sha256: string;
  url: string;
};

describe("forge-version.json", () => {
  it("pins a version, a release asset URL, its sha256 and the desktop jar", () => {
    expect(version.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(version.url).toContain(`/releases/download/forge-${version.version}/`);
    expect(version.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(version.jar).toBe(`forge-gui-desktop-${version.version}-jar-with-dependencies.jar`);
  });
});

describe("findForgeJar", () => {
  it("picks the desktop jar with dependencies, not the mobile or editor jars", () => {
    const files = [
      "adventure-editor-jar-with-dependencies.jar",
      "forge-gui-mobile-dev-2.0.16-jar-with-dependencies.jar",
      "forge-gui-desktop-2.0.16-jar-with-dependencies.jar",
      "gdx-particle-editor.jar",
      "res",
    ];
    expect(findForgeJar(files)).toBe("forge-gui-desktop-2.0.16-jar-with-dependencies.jar");
  });

  it("returns null when there is no desktop jar", () => {
    expect(findForgeJar(["forge.exe", "res"])).toBeNull();
  });
});

describe("simArgs", () => {
  const base = {
    jar: "forge-gui-desktop-2.0.16-jar-with-dependencies.jar",
    deckDir: "/tmp/decks",
    decks: ["1-a.dck", "2-b.dck", "3-c.dck", "4-d.dck"],
  };

  it("runs headless Commander sim with defaults: 1 game, 300 s clock, full log", () => {
    expect(simArgs(base)).toEqual([
      "-Xmx3g",
      "-Djava.awt.headless=true",
      "-Dfile.encoding=UTF-8",
      "-Dsun.stdout.encoding=UTF-8",
      "-Dsun.stderr.encoding=UTF-8",
      "-Dio.netty.tryReflectionSetAccessible=true",
      "-jar",
      "forge-gui-desktop-2.0.16-jar-with-dependencies.jar",
      "sim",
      "-D",
      "/tmp/decks",
      "-d",
      "1-a.dck",
      "2-b.dck",
      "3-c.dck",
      "4-d.dck",
      "-f",
      "Commander",
      "-n",
      "1",
      "-c",
      "300",
    ]);
  });

  it("adds games, clock, seed, quiet and heap size when given", () => {
    const args = simArgs({ ...base, games: 3, clockSec: 60, seed: 7, quiet: true, xmx: "3g" });
    expect(args[0]).toBe("-Xmx3g");
    expect(args.slice(-7)).toEqual(["-n", "3", "-c", "60", "-s", "7", "-q"]);
  });

  it("keeps the heap a parameter: 3g by default (2g ran out on a Krenko deck), 4g for an OOM retry", () => {
    expect(DEFAULT_XMX).toBe("3g");
    expect(OOM_RETRY_XMX).toBe("4g");
    expect(simArgs({ ...base, xmx: OOM_RETRY_XMX })[0]).toBe("-Xmx4g");
  });

  it("rejects fewer than 2 decks and non-integer counts", () => {
    expect(() => simArgs({ ...base, decks: ["1-a.dck"] })).toThrow(/decks/);
    expect(() => simArgs({ ...base, games: 0 })).toThrow(/games/);
    expect(() => simArgs({ ...base, clockSec: 1.5 })).toThrow(/clock/);
  });
});

describe("PROFILE_PROPERTIES", () => {
  it("keeps Forge's user data and cache inside the install dir", () => {
    expect(PROFILE_PROPERTIES).toContain("userDir=./user/");
    expect(PROFILE_PROPERTIES).toContain("cacheDir=./cache/");
  });
});
