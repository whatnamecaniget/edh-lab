import { describe, expect, it } from "vitest";
import { extractJson } from "../src/json.ts";

describe("extractJson", () => {
  it("parses a bare JSON object", () => {
    expect(extractJson('{"a":1}')).toEqual({ ok: true, value: { a: 1 } });
  });

  it("parses a fenced block with text around it", () => {
    expect(extractJson('Here it is:\n```json\n{"a":[1,2]}\n```\nDone.')).toEqual({
      ok: true,
      value: { a: [1, 2] },
    });
  });

  it("parses the outermost object when there is prose around it and no fence", () => {
    expect(extractJson('Sure. {"a":{"b":"}"}} Hope that helps')).toEqual({
      ok: true,
      value: { a: { b: "}" } },
    });
  });

  it("fails with a short reason on no object or bad JSON", () => {
    const none = extractJson("no json here");
    expect(none.ok).toBe(false);
    const bad = extractJson('{"a": 1,}');
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error).toMatch(/not valid JSON/);
  });
});
