/** Pulls the guide JSON out of the model's answer: a bare object, a fenced block, or an object inside prose. */

export type ExtractResult = { ok: true; value: unknown } | { ok: false; error: string };

const FENCE = /```(?:json)?\s*\n([\s\S]*?)\n?```/;

export function extractJson(text: string): ExtractResult {
  const fenced = FENCE.exec(text)?.[1];
  const candidate = fenced ?? outermostObject(text);
  if (candidate === undefined) return { ok: false, error: "the answer has no JSON object" };
  try {
    return { ok: true, value: JSON.parse(candidate) };
  } catch (e) {
    return {
      ok: false,
      error: `the answer is not valid JSON (${e instanceof Error ? e.message : String(e)})`,
    };
  }
}

/** From the first `{` to its matching `}`, skipping braces inside strings. */
function outermostObject(text: string): string | undefined {
  const start = text.indexOf("{");
  if (start < 0) return undefined;
  let depth = 0;
  let inString = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (ch === "\\") i++;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "{") depth++;
    else if (ch === "}" && --depth === 0) return text.slice(start, i + 1);
  }
  return text.slice(start);
}
