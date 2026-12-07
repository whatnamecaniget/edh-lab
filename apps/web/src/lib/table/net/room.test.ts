import { describe, expect, it } from "vitest";
import { createRoom, inviteHash, parseInviteHash } from "./room";

describe("invite links", () => {
  it("makes a random room id and secret each time", () => {
    const a = createRoom();
    const b = createRoom();
    expect(a.roomId).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(a.secret).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a.roomId).not.toBe(b.roomId);
    expect(a.secret).not.toBe(b.secret);
  });

  it("round-trips through the URL fragment", () => {
    const room = createRoom();
    const hash = inviteHash(room);
    expect(hash.startsWith("#")).toBe(true);
    expect(parseInviteHash(hash)).toEqual(room);
  });

  it.each([
    "",
    "#",
    "#main",
    "#r=abc&k=def",
    `#r=${"a".repeat(22)}`,
    `#r=${"a".repeat(22)}&k=${"<".repeat(43)}`,
  ])("rejects %j", (hash) => expect(parseInviteHash(hash)).toBeNull());
});
