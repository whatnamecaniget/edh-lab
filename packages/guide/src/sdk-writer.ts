/**
 * `GuideWriter` on the Claude Agent SDK (`@anthropic-ai/claude-agent-sdk`). This module only imports SDK
 * types; the CLI loads the SDK itself (dynamic import) and passes its `query` in, so tests drive this
 * adapter with a fake `query` and nothing here can start Claude Code by accident.
 *
 * Each `write` is one single-turn query with no tools, no settings files (CLAUDE.md is not loaded), no MCP
 * configuration (`strictMcpConfig`) and no saved session. Auth: the Claude Code process inherits CLAUDE_CODE_OAUTH_TOKEN from the environment; the
 * token is never passed as an option or argument. Its stderr goes through the redacting logger.
 */
import type { Options } from "@anthropic-ai/claude-agent-sdk";
import type { Logger } from "./log.ts";
import type { GuideWriter } from "./writer.ts";

export type SdkOptions = Options;

/** The part of the SDK's `query` this adapter uses. */
export type QueryFn = (params: { prompt: string; options: SdkOptions }) => AsyncIterable<{ type: string }>;

export type Effort = "low" | "medium" | "high" | "xhigh" | "max";

export interface SdkWriterOptions {
  model: string;
  systemPrompt: string;
  /** Working directory of the Claude Code process (an empty temp dir in Actions). */
  cwd: string;
  log: Logger;
  effort?: Effort;
}

interface ResultLike {
  type: "result";
  subtype: string;
  is_error?: boolean;
  result?: string;
  errors?: string[];
  total_cost_usd?: number;
}

const isResult = (m: { type: string }): m is ResultLike => m.type === "result";

export function sdkWriter(query: QueryFn, o: SdkWriterOptions): GuideWriter & { costUsd(): number } {
  let cost = 0;
  return {
    costUsd: () => cost,
    async write(prompt: string): Promise<string> {
      const options: SdkOptions = {
        model: o.model,
        systemPrompt: o.systemPrompt,
        tools: [],
        maxTurns: 2,
        settingSources: [],
        persistSession: false,
        // No MCP servers from .mcp.json, user settings or plugins: the writer has no tools at all.
        strictMcpConfig: true,
        cwd: o.cwd,
        stderr: (data: string) => o.log.warn(`claude: ${data.trimEnd()}`),
        ...(o.effort ? { effort: o.effort } : {}),
      };
      let result: ResultLike | undefined;
      for await (const m of query({ prompt, options })) if (isResult(m)) result = m;
      if (!result) throw new Error("Agent SDK: the query ended with no result");
      cost += result.total_cost_usd ?? 0;
      if (result.subtype !== "success") {
        throw new Error(`Agent SDK: ${result.subtype}: ${(result.errors ?? []).join("; ") || "no details"}`);
      }
      if (result.is_error) throw new Error(`Agent SDK: ${result.result ?? "error with no text"}`);
      return result.result ?? "";
    },
  };
}
