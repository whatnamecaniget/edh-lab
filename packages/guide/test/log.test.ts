import { describe, expect, it } from "vitest";
import { createLogger, REDACTED, redact } from "../src/log.ts";
import { MissingTokenError, readToken, TOKEN_ENV } from "../src/token.ts";

const TOKEN = "sk-ant-oat01-SECRETvalue_1234567890";

describe("redact", () => {
  it("replaces every occurrence of every secret", () => {
    expect(redact(`a ${TOKEN} b ${TOKEN}`, [TOKEN])).toBe(`a ${REDACTED} b ${REDACTED}`);
  });

  it("replaces the longer secret first when one contains another", () => {
    expect(redact("xx-abcdef-yy", ["abcd", "abcdef"])).toBe(`xx-${REDACTED}-yy`);
  });

  it("ignores empty and very short secrets (they would shred normal text)", () => {
    expect(redact("a b c", ["", "a"])).toBe("a b c");
  });
});

describe("createLogger", () => {
  it("never writes the token, whatever the level", () => {
    const lines: string[] = [];
    const log = createLogger({ secrets: [TOKEN], sink: (_level, line) => lines.push(line) });
    log.info(`token is ${TOKEN}`);
    log.warn(`Authorization: Bearer ${TOKEN}`);
    log.error(new Error(`failed with ${TOKEN}`).message);
    expect(lines).toHaveLength(3);
    for (const l of lines) {
      expect(l).not.toContain(TOKEN);
      expect(l).toContain(REDACTED);
    }
  });

  it("passes levels through to the sink", () => {
    const seen: string[] = [];
    const log = createLogger({ secrets: [], sink: (level, line) => seen.push(`${level}:${line}`) });
    log.info("i");
    log.warn("w");
    log.error("e");
    expect(seen).toEqual(["info:i", "warn:w", "error:e"]);
  });

  it("redacts secrets added later (the token is read after the logger exists)", () => {
    const lines: string[] = [];
    const log = createLogger({ secrets: [], sink: (_l, line) => lines.push(line) });
    log.addSecret(TOKEN);
    log.info(TOKEN);
    expect(lines).toEqual([REDACTED]);
  });
});

describe("readToken", () => {
  it(`reads ${TOKEN_ENV} from the environment only`, () => {
    expect(readToken({ [TOKEN_ENV]: TOKEN })).toBe(TOKEN);
  });

  it("fails with a clear message, naming the secret but not any value, when it is missing or blank", () => {
    for (const env of [{}, { [TOKEN_ENV]: "" }, { [TOKEN_ENV]: "   " }, { ANTHROPIC_API_KEY: TOKEN }]) {
      let err: unknown;
      try {
        readToken(env);
      } catch (e) {
        err = e;
      }
      expect(err).toBeInstanceOf(MissingTokenError);
      const msg = (err as Error).message;
      expect(msg).toContain(TOKEN_ENV);
      expect(msg).toContain("docs/guide-notes.md");
      expect(msg).not.toContain(TOKEN);
    }
  });
});
