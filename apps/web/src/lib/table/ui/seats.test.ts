import { describe, expect, it } from "vitest";
import type { SeatInfo } from "../session/protocol";
import type { GameView } from "./model";
import { initial, portraitSrc, seatKind, seatTag, seatTone, waitingSeats } from "./seats";

const seat = (over: Partial<SeatInfo> = {}): SeatInfo => ({
  seat: 1,
  name: "Robin",
  host: false,
  deck: null,
  ready: true,
  presence: "connected",
  bot: null,
  ...over,
});

const view = (over: Record<string, unknown>): GameView =>
  ({ you: 0, decisions: [], turn: null, setup: null, phase: "playing", ...over }) as unknown as GameView;

describe("seat identity", () => {
  it("a seat keeps one of four colours by its number, the same for every viewer", () => {
    expect([0, 1, 2, 3, 4].map(seatTone)).toEqual([0, 1, 2, 3, 0]);
    expect(seatTone(-1)).toBe(0);
  });

  it("tells a person from a bot without colour: the kind and the words under the name", () => {
    expect(seatKind(seat())).toBe("human");
    expect(seatKind(seat({ bot: "basic" }))).toBe("bot");
    expect(seatKind(undefined)).toBe("human");
    expect(seatTag(seat({ bot: "threat-aware" }))).toBe("Bot, hard");
    expect(seatTag(seat({ bot: "random" }))).toBe("Bot, easy");
    expect(seatTag(seat({ bot: "basic" }))).toBe("Bot, medium");
    expect(seatTag(seat({ bot: "custom" }))).toBe("Bot");
    expect(seatTag(seat())).toBe("Connected");
    expect(seatTag(seat({ presence: "away" }))).toBe("Away");
    expect(seatTag(seat({ presence: "disconnected" }))).toBe("Reconnecting");
    expect(seatTag(undefined)).toBe("Connected");
  });

  it("the words say who has priority and who is deciding", () => {
    expect(seatTag(seat(), { priority: true })).toBe("Connected, has priority");
    expect(seatTag(seat({ bot: "basic" }), { priority: true, deciding: true })).toBe(
      "Bot, medium, has priority, deciding",
    );
  });

  it("the portrait is Scryfall's own art crop of the commander, from the printing or the card data", () => {
    const id = "a577ba08-0aa8-45be-aa83-d5078770127c";
    expect(portraitSrc({ oracleId: "x", name: "Edgar Markov", printingId: id }, undefined)).toBe(
      `https://cards.scryfall.io/art_crop/front/a/5/${id}.jpg`,
    );
    expect(
      portraitSrc({ oracleId: "x", name: "Edgar Markov" }, "https://cards.scryfall.io/normal/front/a/5/x.jpg?1"),
    ).toBe("https://cards.scryfall.io/art_crop/front/a/5/x.jpg?1");
    expect(portraitSrc({ oracleId: "x", name: "Edgar Markov" }, "")).toBe("");
    expect(portraitSrc(undefined, undefined)).toBe("");
  });

  it("without a picture the medallion shows the name's first letter", () => {
    expect(initial("robin")).toBe("R");
    expect(initial("  Bot 3 (threat-aware)")).toBe("B");
    expect(initial("")).toBe("?");
  });
});

describe("who the game waits on", () => {
  it("CR 117.3: the player with priority, when nobody has a decision to make", () => {
    expect([...waitingSeats(view({ turn: { priority: 2 } }))]).toEqual([2]);
  });

  it("CR 608.2: the players with an open decision come before priority", () => {
    expect([...waitingSeats(view({ turn: { priority: 2 }, decisions: [{ seat: 1 }, { seat: 3 }, { seat: 1 }] }))]).toEqual(
      [1, 3],
    );
  });

  it("CR 103.5: during opening hands, the player who must keep or mulligan", () => {
    expect([...waitingSeats(view({ phase: "setup", setup: { waitingOn: 3 } }))]).toEqual([3]);
  });

  it("nobody once the game has ended", () => {
    expect([...waitingSeats(view({ phase: "ended", turn: { priority: 1 } }))]).toEqual([]);
    expect([...waitingSeats(null)]).toEqual([]);
  });
});
