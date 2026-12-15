import { engine } from "@edh-lab/core";
import { describe, expect, it } from "vitest";
import type { JsonValue } from "../session/wire";
import { type EngineHost, engineGame, engineView, LOG_PAGE, REACT_MS, RUNTIME } from "./engine-game";
import { fixtureDeck } from "./test-world";

const players = [0, 1, 2, 3].map((i) => ({ name: `P${i}`, deck: fixtureDeck(i) }));
const create = (ruleMode = "strict", seed = 11): EngineHost =>
  engineGame.create(players, seed, { ruleMode }) as EngineHost;

/** Bots play every seat until `until` holds. */
function botsUntil(g: EngineHost, until: (s: engine.GameState) => boolean, cap = 3_000): void {
  for (let i = 0; i < cap && !until(g.state); i++) {
    const seat = engine.pendingActors(g.state)[0];
    if (seat === undefined || !g.botMove?.(seat, "basic")) throw new Error("stuck");
  }
  if (!until(g.state)) throw new Error("never got there");
}

describe("engineGame", () => {
  it("plays as the proven seat only: an actor inside the intent is refused, the seat must hold priority", () => {
    const g = create();
    botsUntil(g, (s) => s.phase === "playing");
    const holder = Number(g.state.turn?.priority?.slice(1));
    const other = (holder + 1) % 4;
    // The refusal carries the engine's own sentence (and the rule, when it has one).
    expect(g.apply({ type: "passPriority", actor: holder }, other, { allowed: true })).toMatchObject({
      ok: false,
      error: "bad-intent",
      consent: false,
      message: expect.stringContaining("Malformed intent"),
    });
    // CR 117.1: only the player with priority acts, and the refusal says so with the rule number.
    expect(g.apply({ type: "passPriority" }, other, { allowed: true })).toMatchObject({
      error: "no-priority",
      cr: expect.stringMatching(/^117\./),
    });
    expect(g.apply("pass", holder, { allowed: false })).toMatchObject({ error: "bad-intent" });
    expect(g.apply({ type: "passPriority" }, holder, { allowed: false })).toEqual({ ok: true });
  });

  it("takes an abstention only from the host session (SubmitOptions.host), and mirrors the undo vote", () => {
    const g = create();
    botsUntil(g, (s) => s.phase === "playing" && s.history.length > 0);
    expect(g.undoIntent()).toEqual({ type: "requestUndo" });
    expect(g.apply({ type: "requestUndo" }, 1, { allowed: false })).toEqual({ ok: true });
    expect(g.vote?.()).toMatchObject({ by: 1, voters: [0, 2, 3], yes: [] });
    expect(g.waitingOn?.()).toEqual([0, 2, 3]);
    expect(g.apply(g.voteIntent?.(2, "yes"), 2, { allowed: false })).toEqual({ ok: true });
    expect(g.vote?.()?.yes).toEqual([2]);
    const abstain = g.voteIntent?.(0, "abstain");
    expect(g.apply(abstain, 0, { allowed: true })).toMatchObject({ ok: false, error: "not-yours" });
    expect(g.apply(abstain, 0, { allowed: false, host: true })).toEqual({ ok: true });
    expect(g.vote?.()).toBeNull();
    expect(g.describe(abstain, 0)).toBe("can't answer: the undo request lapses");
  });

  it("CR 400.2, 608.2d: a decision goes to the deciding seat's prompt only, and its answer goes back by id or bare", () => {
    const g = create();
    botsUntil(g, (s) => s.phase === "playing" && s.decisions.length > 0);
    const d = g.state.decisions[0] as engine.Decision;
    for (let seat = 0; seat < 4; seat++) {
      if (seat === d.seat) expect(g.prompt(seat)).toEqual({ decisions: [d] } as unknown as JsonValue);
      else expect(g.prompt(seat)).toBeNull();
    }
    expect(g.answer((d.seat + 1) % 4, { done: true })).toMatchObject({ ok: false, error: "no-prompt" });
    // A manual window ranks table actions first (the bot makes the token by hand): take its answer to the window.
    const ranked = engine.bots.botRank(g.state, d.seat, "basic", engine.bots.createRng(1), RUNTIME);
    const answer = ranked.intents.find((i) => i.type === "answerDecision");
    if (answer?.type !== "answerDecision") throw new Error("the bot did not answer");
    expect(g.answer(d.seat, { decision: answer.decision, answer: answer.answer })).toEqual({ ok: true });
  });

  it("assist mode: a rules refusal says it can be confirmed, and goes through with confirm (CR 305.2 land drop)", () => {
    const g = create("assist", 12);
    const lands = (s: engine.GameState, seat: number) =>
      (s.table.players[seat]?.zones.hand ?? []).filter((c) =>
        s.cards[c.face.oracleId]?.type.includes("Land"),
      );
    botsUntil(g, (s) => {
      const t = s.turn;
      const seat = t ? Number(t.turn.active.slice(1)) : -1;
      return (
        s.phase === "playing" &&
        s.decisions.length === 0 &&
        t?.priority === t?.turn.active &&
        (t?.turn.landsPlayed[t.turn.active] ?? 0) > 0 &&
        lands(s, seat).length > 0 &&
        engine.legalIntents(s, seat).pass
      );
    });
    const seat = Number(g.state.turn?.turn.active.slice(1));
    const card = lands(g.state, seat)[0]?.id ?? 0;
    expect(g.apply({ type: "playLand", card }, seat, { allowed: false })).toMatchObject({
      ok: false,
      error: "land-drop:confirm",
      consent: false,
      cr: "305.2",
    });
    expect(g.apply({ type: "playLand", card, confirm: true }, seat, { allowed: false })).toEqual({
      ok: true,
    });
  });

  it("reports who is out and the winner, saves and restores, and rolls back to a checkpoint", () => {
    const g = create();
    botsUntil(g, (s) => s.phase === "playing");
    const point = g.checkpoint();
    const before = g.serialise();
    expect(g.apply({ type: "concede" }, 2, { allowed: false })).toEqual({ ok: true });
    expect(g.outcome()).toEqual({ eliminated: [2], over: false, winners: [] });
    expect(g.describe({ type: "concede" }, 2)).toMatch(/^concede/);
    g.rollback(point);
    expect(g.serialise()).toEqual(before);
    for (const seat of [0, 1, 3]) g.apply({ type: "concede" }, seat === 0 ? 0 : seat, { allowed: false });
    const out = g.outcome();
    expect(out.over).toBe(true);
    expect(out.winners).toEqual([2]);
    const back = engineGame.restore(JSON.parse(JSON.stringify(g.serialise())));
    expect(back?.outcome()).toEqual(out);
    expect(back?.viewFor(1)).toEqual(g.viewFor(1));
    expect(engineGame.restore({ v: 1 })).toBeNull();
    expect(engineGame.restore(null)).toBeNull();
  });

  it("pages the log in views, so a new event appends instead of rewriting a sliding window", () => {
    const g = create();
    botsUntil(g, (s) => (s.log.at(-1)?.seq ?? 0) > 5 * LOG_PAGE);
    const view = engineView(g.state, 1);
    const full = engine.viewForSeat(g.state, 1, RUNTIME);
    expect({ ...view, log: [] }).toEqual({ ...full, log: [] });
    expect(view.log.length).toBeGreaterThanOrEqual(LOG_PAGE);
    expect(view.log.length).toBeLessThanOrEqual(2 * LOG_PAGE);
    expect(view.log.at(-1)).toEqual(g.state.log.at(-1));
    expect((view.log[0]?.seq ?? 0) % LOG_PAGE).toBe(1);
  });

  it("bots move only for a seat the game waits on, after a thinking time from the engine's hint", () => {
    const g = create();
    const waiting = engine.pendingActors(g.state)[0] ?? 0;
    const idle = (waiting + 1) % 4;
    expect(g.botDelay?.(idle, "basic")).toBeNull();
    expect(g.botMove?.(idle, "basic")).toBeNull();
    const delay = g.botDelay?.(waiting, "basic") ?? 0;
    expect(delay).toBe(
      engine.bots.botThinkDelayHint(
        engine.bots.botChoose(g.state, waiting, "basic", engine.bots.createRng(1)),
        "basic",
      ),
    );
    const move = g.botMove?.(waiting, "basic");
    expect(move?.intent).toMatchObject({ type: expect.stringMatching(/keepHand|mulligan/) });
    // CR 400.2: "Keeps 2 lands" would tell the table about a hidden hand.
    expect(move?.note).toBe("");
  });

  it("CR 400.2: answering another player's spell takes one flat, jittered time, so a quick pass reveals nothing", () => {
    const g = create("strict", 13);
    const reacting = (s: engine.GameState): boolean => {
      const top = s.turn?.stack.at(-1);
      const seat = engine.pendingActors(s)[0];
      return (
        top !== undefined && seat !== undefined && top.controller !== `p${seat}` && s.decisions.length === 0
      );
    };
    botsUntil(g, reacting, 20_000);
    const seat = engine.pendingActors(g.state)[0] ?? 0;
    const delay = g.botDelay?.(seat, "basic") ?? 0;
    expect(delay).toBeGreaterThanOrEqual(REACT_MS);
    expect(delay).toBeLessThan(REACT_MS + 300);
  });
});
