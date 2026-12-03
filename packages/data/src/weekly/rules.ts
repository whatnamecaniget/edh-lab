import { createRequester, type HttpDeps, type Requester } from "../http.ts";

export const RULES_PAGE_URL = "https://magic.wizards.com/en/rules";
export const RULES_GAP_MS = 1000;

/** Finds the Comprehensive Rules .txt URL in the rules page HTML or markdown; spaces are percent-encoded. */
export function parseRulesUrl(html: string, base = RULES_PAGE_URL): string {
  const found: string[] = [];
  for (const m of html.matchAll(/(?:href\s*=\s*["']|\]\(<?)([^"'>)]+?\.txt)(?=["'>)])/gi)) {
    if (m[1]) found.push(m[1].trim());
  }
  const pick = found.find((u) => /comp\s*rules/i.test(u)) ?? found[0];
  if (!pick) throw new Error("no Comprehensive Rules .txt link found on the rules page");
  return encodeURI(decodeURI(new URL(pick, base).href));
}

export interface RulesResult {
  url: string;
  text: string;
}

export async function fetchRules(
  opts: { http?: Requester; deps?: Partial<HttpDeps> } = {},
): Promise<RulesResult> {
  const http = opts.http ?? createRequester(RULES_GAP_MS, opts.deps);
  const page = await http.get(RULES_PAGE_URL, "text/html,*/*;q=0.8");
  if (!page.ok) throw new Error(`rules page failed: HTTP ${page.status}`);
  const url = parseRulesUrl(await page.text());
  const res = await http.get(url, "text/plain,*/*;q=0.8");
  if (!res.ok) throw new Error(`rules download failed: HTTP ${res.status} (${url})`);
  const text = await res.text();
  if (!/^\s*﻿?\s*Magic: The Gathering Comprehensive Rules/i.test(text) && !text.includes("903.")) {
    throw new Error("downloaded rules text does not look like the Comprehensive Rules");
  }
  return { url, text };
}
