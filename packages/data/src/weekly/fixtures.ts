import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

/** A fetch that serves test/fixtures instead of the network (used by `--fixtures`). */
export function fixtureFetch(fixturesDir: string): typeof fetch {
  const read = (f: string) => readFile(resolve(fixturesDir, f), "utf8");
  return (async (input: string | URL | Request) => {
    const url = String(input);
    if (url.startsWith("https://backend.commanderspellbook.com/variants/")) {
      return new Response(
        await read(url.includes("offset=2") ? "spellbook_page2.json" : "spellbook_page1.json"),
      );
    }
    if (url.startsWith("https://api.scryfall.com/cards/search")) {
      return new Response(
        await read(url.includes("page=2") ? "scryfall_search_page2.json" : "scryfall_search_page1.json"),
      );
    }
    if (url.startsWith("https://api.scryfall.com/cards/named")) {
      return new Response(await read("scryfall_named_lutri.json"));
    }
    if (url === "https://magic.wizards.com/en/rules")
      return new Response(await read("rules_page.sample.html"));
    if (url.endsWith(".txt")) return new Response(await read("rules.sample.txt"));
    return new Response("not found", { status: 404 });
  }) as typeof fetch;
}
