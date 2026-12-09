import { describe, expect, it } from "vitest";
import { createRoom, inviteHash, parseInviteHash, parseInviteTurn } from "./room";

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

  const turn = [{ urls: ["turn:relay.example.test:80"], username: "u", credential: "c" }];

  it("carries the relay in the fragment, and the room still parses", () => {
    const room = createRoom();
    const hash = inviteHash(room, turn);
    expect(hash).toMatch(/^#r=[\w-]{22}&k=[\w-]{43}&t=[\w-]+$/);
    expect(parseInviteHash(hash)).toEqual(room);
    expect(parseInviteTurn(hash)).toEqual(turn);
  });

  it("is unchanged without a relay", () => {
    const room = createRoom();
    expect(inviteHash(room, [])).toBe(inviteHash(room));
    expect(parseInviteTurn(inviteHash(room))).toEqual([]);
  });

  it.each(["&t=", "&t=%%%", "&t=bm90IGpzb24", `&t=${"A".repeat(50_000)}`, "&x=1"])(
    "ignores the bad relay part %#, and still joins",
    (extra) => {
      const room = createRoom();
      const hash = inviteHash(room) + extra;
      expect(parseInviteHash(hash)).toEqual(room);
      expect(parseInviteTurn(hash)).toEqual([]);
    },
  );

  it.each([
    "",
    "#",
    "#main",
    "#r=abc&k=def",
    `#r=${"a".repeat(22)}`,
    `#r=${"a".repeat(22)}&k=${"<".repeat(43)}`,
  ])("rejects %j", (hash) => expect(parseInviteHash(hash)).toBeNull());
});
