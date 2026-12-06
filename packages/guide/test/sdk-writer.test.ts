/** The Agent SDK adapter, driven by a fake `query` (the real SDK is never run in tests). */
import { describe, expect, it } from "vitest";
import { createLogger } from "../src/log.ts";
import { type QueryFn, type SdkOptions, sdkWriter } from "../src/sdk-writer.ts";

function fakeQuery(messages: object[]): QueryFn & { calls: { prompt: string; options: SdkOptions }[] } {
  const calls: { prompt: string; options: SdkOptions }[] = [];
  const fn = (params: { prompt: string; options: SdkOptions }) => {
    calls.push(params);
    return (async function* () {
      for (const m of messages) yield m as { type: string };
    })();
  };
  return Object.assign(fn, { calls });
}

const quiet = createLogger({ secrets: [], sink: () => {} });
const opts = { model: "claude-opus-5-5", systemPrompt: "SYSTEM", cwd: "/tmp/x", log: quiet };

describe("sdkWriter", () => {
  it("returns the result text and runs with no tools, no settings files and no saved session", async () => {
    const q = fakeQuery([
      { type: "system", subtype: "init" },
      { type: "assistant", message: {} },
      { type: "result", subtype: "success", is_error: false, result: '{"ok":1}', total_cost_usd: 0.25 },
    ]);
    const w = sdkWriter(q, opts);
    expect(await w.write("PROMPT")).toBe('{"ok":1}');
    expect(w.costUsd()).toBeCloseTo(0.25);
    const call = q.calls[0];
    expect(call?.prompt).toBe("PROMPT");
    expect(call?.options).toMatchObject({
      model: "claude-opus-5-5",
      systemPrompt: "SYSTEM",
      tools: [],
      settingSources: [],
      persistSession: false,
      strictMcpConfig: true,
      cwd: "/tmp/x",
    });
  });

  it("adds up the cost estimate over calls", async () => {
    const q = fakeQuery([{ type: "result", subtype: "success", result: "x", total_cost_usd: 0.1 }]);
    const w = sdkWriter(q, opts);
    await w.write("a");
    await w.write("b");
    expect(w.costUsd()).toBeCloseTo(0.2);
  });

  it("throws on an error result, an is_error success, or no result at all", async () => {
    await expect(
      sdkWriter(
        fakeQuery([{ type: "result", subtype: "error_max_turns", errors: ["too many turns"] }]),
        opts,
      ).write("p"),
    ).rejects.toThrow(/error_max_turns.*too many turns/);
    await expect(
      sdkWriter(
        fakeQuery([{ type: "result", subtype: "success", is_error: true, result: "API Error: 401" }]),
        opts,
      ).write("p"),
    ).rejects.toThrow(/API Error: 401/);
    await expect(sdkWriter(fakeQuery([{ type: "assistant" }]), opts).write("p")).rejects.toThrow(/no result/);
  });

  it("sends the SDK's stderr through the redacting logger", async () => {
    const lines: string[] = [];
    const log = createLogger({ secrets: ["tok-SECRET-123"], sink: (_l, line) => lines.push(line) });
    const q = fakeQuery([{ type: "result", subtype: "success", result: "x" }]);
    const w = sdkWriter(q, { ...opts, log });
    await w.write("p");
    q.calls[0]?.options.stderr?.("debug: token=tok-SECRET-123\n");
    expect(lines.join("\n")).not.toContain("tok-SECRET-123");
    expect(lines.join("\n")).toContain("token=");
  });
});
