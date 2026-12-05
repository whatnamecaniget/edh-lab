import { readdirSync, readFileSync } from "node:fs";
import { findForgeJar } from "../forge.ts";

/** The pin (`packages/forge-runner/forge-version.json`): version, release asset, sha256 and jar name. */
export interface ForgePin {
  version: string;
  jar: string;
}

export function readPin(): ForgePin {
  return JSON.parse(readFileSync(new URL("../../forge-version.json", import.meta.url), "utf8")) as ForgePin;
}

/**
 * The jar to run among the install dir's file names: the pinned jar when it is there, else the first desktop jar
 * (`findForgeJar`), so a stray second Forge version in the same dir is never picked by accident.
 */
export function pickForgeJar(files: readonly string[], pinned?: string): string | null {
  if (pinned !== undefined && files.includes(pinned)) return pinned;
  return findForgeJar(files);
}

/** `pickForgeJar` over the files of `forgeDir`, preferring the pinned jar. */
export function forgeJarIn(forgeDir: string, pinned: string | undefined = readPin().jar): string | null {
  return pickForgeJar(readdirSync(forgeDir), pinned);
}
