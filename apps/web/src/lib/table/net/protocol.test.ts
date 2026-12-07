import { describe, expect, it } from "vitest";
import { cleanText, parseGuestMessage, parseHostMessage } from "./protocol";

const state = { v: 1, t: "state", counter: 3, players: 2, you: 1, chat: [{ seat: 0, text: "hi" }] };

describe("peer messages are untrusted", () => {
  it("accepts the two guest intents and drops extra fields", () => {
    expect(parseGuestMessage({ v: 1, t: "count", by: 1, evil: true })).toEqual({ v: 1, t: "count", by: 1 });
    expect(parseGuestMessage({ v: 1, t: "chat", text: " gl hf " })).toEqual({
      v: 1,
      t: "chat",
      text: "gl hf",
    });
  });

  it.each([
    null,
    "count",
    [],
    { t: "count", by: 1 },
    { v: 2, t: "count", by: 1 },
    { v: 1, t: "count", by: 100 },
    { v: 1, t: "chat", text: "" },
    { v: 1, t: "chat", text: 5 },
    { v: 1, t: "chat", text: "x".repeat(201) },
    { v: 1, t: "state" },
  ])("rejects guest message %j", (raw) => expect(parseGuestMessage(raw)).toBeNull());

  it("accepts a host state and a full notice", () => {
    expect(parseHostMessage({ ...state, extra: 1 })).toEqual(state);
    expect(parseHostMessage({ v: 1, t: "full" })).toEqual({ v: 1, t: "full" });
  });

  it.each([
    { ...state, counter: 1.5 },
    { ...state, counter: 1e12 },
    { ...state, players: 5 },
    { ...state, you: 4 },
    { ...state, you: 0 },
    { ...state, chat: "hi" },
    { ...state, chat: [{ seat: 9, text: "hi" }] },
    { ...state, chat: [{ seat: 0, text: "x".repeat(201) }] },
    { ...state, chat: Array.from({ length: 21 }, () => ({ seat: 0, text: "a" })) },
  ])("rejects host message %j", (raw) => expect(parseHostMessage(raw)).toBeNull());

  it("strips control and direction-override characters", () => {
    expect(cleanText("a\x00b\nc\u{202e}d")).toBe("a b c d");
  });
});
