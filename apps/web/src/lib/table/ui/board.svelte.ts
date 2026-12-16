/**
 * The table screen's working state: the latest view, what the player is building (a spell with targets, an
 * attack, blocks, a manual window selection) and the one way moves go out. Components share it as `ctx`.
 */
import type { CompactCard, engine } from "@edh-lab/core";
import { type ReportEntry, ReportList } from "../report";
import type { Outcome } from "../session/host";
import { animatedInfo, animatedPT } from "./animated";
import type { TableClient } from "./client";
import { Fx } from "./fx.svelte";
import {
  type AbilityHint,
  abilitiesByCard,
  type CardLookup,
  type CardView,
  type CastHint,
  cardImageSrc,
  cardsById,
  castsByCard,
  changedPT,
  errorText,
  type GameView,
  infoOf,
  isCombatStep,
  isSick,
  landIds,
  needsConfirm,
  type SickTracker,
  sameTarget,
  type TargetChoice,
  type TargetSpecHint,
  toggleTarget,
  trackSickness,
} from "./model";
import { type RefusalInfo, refusalInfo } from "./refusals";

/** A spell or ability being put together: modes, X, targets, then how to pay. */
export interface Building {
  kind: "cast" | "ability";
  card: number;
  name: string;
  cast?: CastHint;
  ability?: AbilityHint;
  modes: number[];
  x: number;
  targets: Record<string, TargetChoice[]>;
  /** null: auto-pay; otherwise the permanents the player picked to tap. */
  sources: number[] | null;
}

export type Mode = "idle" | "build" | "attack" | "block" | "manual";

export class BoardCtx {
  view = $state.raw<GameView | null>(null);
  cards: CardLookup;
  client: TableClient;
  sick = $state.raw<SickTracker | null>(null);
  combatTurn = $state<number | null>(null);

  building = $state<Building | null>(null);
  attackers = $state<Record<number, engine.AttackTargetChoice>>({});
  /** blocker id → attacker id. */
  blocks = $state<Record<number, number>>({});
  /** The blocker waiting for an attacker to be tapped. */
  blocker = $state<number | null>(null);
  manualCard = $state<number | null>(null);
  /** The card whose actions sheet is open. */
  sheet = $state<number | null>(null);
  zoom = $state<{ card: CardView | null; info: CompactCard | undefined; name: string } | null>(null);
  error = $state("");
  /** The last refusal with its rule number (T-184); `error` is the same sentence on its own. */
  refusal = $state.raw<RefusalInfo | null>(null);
  confirm = $state<{
    intent: Record<string, unknown>;
    code: string;
    cr?: string | undefined;
    message?: string | undefined;
  } | null>(null);
  busy = $state(false);
  /** The board's motion: what just changed, for the components that show it (T-190). */
  fx = new Fx();
  /** Sequence number of the newest log line the screen has seen (the game's own count of moves). */
  private lastSeq = -1;

  byId = $derived(this.view ? cardsById(this.view) : new Map());
  casts = $derived(this.view ? castsByCard(this.view) : new Map<number, CastHint[]>());
  abilities = $derived(this.view ? abilitiesByCard(this.view) : new Map<number, AbilityHint[]>());
  lands = $derived(this.view ? landIds(this.view) : new Set<number>());
  legal = $derived(this.view?.legal ?? null);
  me = $derived(this.view && this.view.you >= 0 ? (this.view.table.players[this.view.you] ?? null) : null);
  manualOpen = $derived(
    (this.legal?.decisions ?? []).some((d) => d.kind === "manual") ||
      (this.view?.ruleMode === "off" && this.view.phase === "playing"),
  );

  mode: Mode = $derived(
    this.building
      ? "build"
      : this.legal?.attack
        ? "attack"
        : this.legal?.block
          ? "block"
          : this.manualOpen
            ? "manual"
            : "idle",
  );

  /** The "Should be automatic" list (T-196c), kept in the browser. */
  reports = new ReportList();
  reportCount = $state(this.reports.count);
  /** The game's seed where the screen knows it (the host's table does). */
  seed: number | null = null;

  reportEntry(card: string, reason: string, text: string): ReportEntry {
    return {
      card,
      reason,
      text,
      turn: this.view?.turn?.number ?? null,
      ruleMode: this.view?.ruleMode ?? "strict",
      seed: this.seed,
    };
  }

  reportNoted(e: ReportEntry): boolean {
    void this.reportCount;
    return this.reports.has(e);
  }

  report(e: ReportEntry): void {
    this.reports.add(e);
    this.reportCount = this.reports.count;
  }

  constructor(client: TableClient, cards: CardLookup) {
    this.client = client;
    this.cards = cards;
    this.fx.cardOf = (id) => this.byId.get(id)?.card;
    this.fx.imageOf = (card) => cardImageSrc(card, this.infoOf(card));
  }

  /** The table is left: the board's motion stops (timers, listeners). */
  dispose(): void {
    this.fx.dispose();
  }

  /** A new view from the host: keep what the player was building only while it still makes sense. */
  setView(view: GameView | null): void {
    if (view) this.fx.observe(this.view, view);
    this.view = view;
    if (!view) return;
    // A refusal belongs to the state it was refused in: once the game moves on, it is stale.
    const seq = view.log.at(-1)?.seq ?? 0;
    if (seq !== this.lastSeq) {
      this.lastSeq = seq;
      this.error = "";
      this.refusal = null;
    }
    this.sick = trackSickness(this.sick, view);
    if (view.turn && isCombatStep(view.turn.step)) this.combatTurn = view.turn.number;
    if (this.building && !this.stillLegal(this.building)) this.building = null;
    if (!view.legal?.attack) this.attackers = {};
    if (!view.legal?.block) {
      this.blocks = {};
      this.blocker = null;
    }
    if (this.manualCard !== null && !cardsById(view).has(this.manualCard)) this.manualCard = null;
    // A card's sheet stays open while the card is still in sight (ids change on every zone change, CR 400.7).
    if (this.sheet !== null && !cardsById(view).has(this.sheet)) this.sheet = null;
  }

  private stillLegal(b: Building): boolean {
    if (b.kind === "cast") return (this.casts.get(b.card) ?? []).some((c) => c.castable);
    return (this.abilities.get(b.card) ?? []).some((a) => a.ability === b.ability?.ability && a.activatable);
  }

  /** T-193: an animated permanent's data shows it as a creature (base P/T, haste: see animated.ts). */
  infoOf = (card: CardView | null | undefined): CompactCard | undefined =>
    animatedInfo(infoOf(this.cards, card), card ? this.view?.animated?.[String(card.id)] : undefined);
  /** The power and toughness chip of a battlefield card (an animated permanent always shows its own). */
  ptOf = (card: CardView): string => {
    const anim = this.view?.animated?.[String(card.id)];
    return anim ? animatedPT(card, anim) : changedPT(card, this.infoOf(card));
  };
  isSick = (card: CardView): boolean => isSick(this.sick, card, this.infoOf(card));

  /** Sends one intent. A refusal shows its words; in assist mode a rules refusal asks to confirm. */
  async send(intent: Record<string, unknown>): Promise<Outcome> {
    this.busy = true;
    this.error = "";
    this.refusal = null;
    const r = await this.client.act(intent);
    this.busy = false;
    if (!r.ok) {
      if (needsConfirm(r.error)) this.confirm = { intent, code: r.error, cr: r.cr, message: r.message };
      else {
        this.error = errorText(r.error);
        // An answer to a decision falls back to the decision's own rule ("decision" stands for many).
        const asked =
          intent.type === "answerDecision"
            ? this.legal?.decisions.find((d) => d.id === intent.decision)
            : undefined;
        this.refusal = refusalInfo(r.error, { cr: r.cr, message: r.message, decisionCr: asked?.cr });
      }
    }
    return r;
  }

  async confirmAnyway(): Promise<void> {
    const c = this.confirm;
    this.confirm = null;
    if (c) await this.send({ ...c.intent, confirm: true });
  }

  async answer(decision: string, answer: unknown): Promise<Outcome> {
    return this.send({ type: "answerDecision", decision, answer });
  }

  /* ---------- building a spell or ability ---------- */

  specs = $derived.by((): TargetSpecHint[] => {
    const b = this.building;
    if (!b) return [];
    if (b.ability) return [...b.ability.targets];
    const modes = b.cast?.modes;
    if (modes && b.modes.length > 0) return b.modes.flatMap((m) => modes.targets[m] ?? []);
    return [...(b.cast?.targets ?? [])];
  });

  /** Targets of the current specs the player could still pick, as keys, for highlighting on the board. */
  candidates = $derived.by((): Map<string, TargetSpecHint> => {
    const out = new Map<string, TargetSpecHint>();
    for (const s of this.specs)
      for (const c of s.candidates) {
        const key = "player" in c ? `p${c.player}` : "card" in c ? `c${c.card}` : `s${c.stack}`;
        if (!out.has(key)) out.set(key, s);
      }
    return out;
  });

  /** `chooseSources`: the player taps the mana sources by hand instead of auto-pay. */
  startCast(hint: CastHint, chooseSources = false): void {
    this.sheet = null;
    this.building = {
      kind: "cast",
      card: hint.card,
      name: hint.name,
      cast: hint,
      modes: [],
      x: 0,
      targets: {},
      sources: chooseSources ? [] : null,
    };
    if (!chooseSources && !hint.modes && !hint.hasX && hint.targets.length === 0) void this.finish();
  }

  startAbility(hint: AbilityHint): void {
    this.sheet = null;
    const name = this.byId.get(hint.card)?.card.face?.name ?? "Ability";
    if (hint.kind === "mana" && hint.targets.length === 0 && !hint.hasX) {
      void this.send({ type: "activateAbility", card: hint.card, ability: hint.ability });
      return;
    }
    this.building = {
      kind: "ability",
      card: hint.card,
      name,
      ability: hint,
      modes: [],
      x: 0,
      targets: {},
      sources: null,
    };
    if (hint.targets.length === 0 && !hint.hasX) void this.finish();
  }

  /** Taps one target candidate (or a payment source in manual payment). */
  pick(choice: TargetChoice): void {
    const b = this.building;
    if (!b) return;
    const spec =
      this.specs.find(
        (s) =>
          s.candidates.some((c) => sameTarget(c, choice)) &&
          (s.max === null ||
            (b.targets[s.id]?.length ?? 0) < s.max ||
            (b.targets[s.id] ?? []).some((t) => sameTarget(t, choice))),
      ) ?? this.specs.find((s) => s.candidates.some((c) => sameTarget(c, choice)));
    if (!spec) return;
    b.targets = toggleTarget(b.targets, spec, choice);
  }

  isPicked(choice: TargetChoice): boolean {
    const b = this.building;
    return !!b && Object.values(b.targets).some((list) => list.some((t) => sameTarget(t, choice)));
  }

  toggleSource(id: number): void {
    const b = this.building;
    if (!b || b.sources === null) return;
    b.sources = b.sources.includes(id) ? b.sources.filter((s) => s !== id) : [...b.sources, id];
  }

  ready(): boolean {
    const b = this.building;
    if (!b) return false;
    const m = b.cast?.modes;
    if (m && (b.modes.length < m.min || b.modes.length > m.max)) return false;
    return this.specs.every((s) => {
      const n = b.targets[s.id]?.length ?? 0;
      return n >= Math.min(s.min, s.candidates.length) && (s.max === null || n <= s.max);
    });
  }

  async finish(): Promise<void> {
    const b = this.building;
    if (!b) return;
    const targets = Object.fromEntries(Object.entries(b.targets).filter(([, v]) => v.length > 0));
    const common = {
      ...(Object.keys(targets).length ? { targets } : {}),
      ...(b.cast?.hasX || b.ability?.hasX ? { x: b.x } : {}),
      ...(b.sources !== null ? { payment: { sources: b.sources } } : {}),
    };
    const intent =
      b.kind === "cast" && b.cast
        ? {
            type: "castSpell",
            card: b.card,
            from: b.cast.from,
            ...(b.cast.face ? { face: b.cast.face } : {}),
            ...(b.cast.modes ? { modes: b.modes } : {}),
            ...common,
          }
        : { type: "activateAbility", card: b.card, ability: b.ability?.ability ?? 0, ...common };
    const r = await this.send(intent);
    if (r.ok || this.confirm) this.building = null;
  }

  /* ---------- combat ---------- */

  toggleAttacker(id: number): void {
    const cand = this.legal?.attack?.candidates.find((c) => c.card === id);
    if (!cand) return;
    if (this.attackers[id]) {
      const { [id]: _, ...rest } = this.attackers;
      this.attackers = rest;
    } else {
      const first = cand.targets[0];
      if (first) this.attackers = { ...this.attackers, [id]: first };
    }
  }

  async declareAttackers(): Promise<void> {
    const attackers = Object.entries(this.attackers).map(([card, target]) => ({
      card: Number(card),
      target,
    }));
    const r = await this.send({ type: "declareAttackers", attackers });
    if (r.ok) this.attackers = {};
  }

  /** Tap a blocker, then the attacker it blocks (or pick from the list). */
  tapForBlock(id: number): void {
    const block = this.legal?.block;
    if (!block) return;
    const cand = block.candidates.find((c) => c.card === id);
    if (cand) {
      if (this.blocks[id] !== undefined) {
        const { [id]: _, ...rest } = this.blocks;
        this.blocks = rest;
        this.blocker = null;
      } else this.blocker = this.blocker === id ? null : id;
      return;
    }
    const b = this.blocker;
    if (b !== null && block.candidates.find((c) => c.card === b)?.attackers.includes(id)) {
      this.blocks = { ...this.blocks, [b]: id };
      this.blocker = null;
    }
  }

  async declareBlockers(): Promise<void> {
    const blockers = Object.entries(this.blocks).map(([card, attacker]) => ({
      card: Number(card),
      attackers: [attacker],
    }));
    const r = await this.send({ type: "declareBlockers", blockers });
    if (r.ok) {
      this.blocks = {};
      this.blocker = null;
    }
  }

  /* ---------- the one tap handler ---------- */

  /** What tapping a card on the table does depends on what the player is doing. */
  tapCard(card: CardView): void {
    switch (this.mode) {
      case "build": {
        const b = this.building;
        if (
          b?.sources !== null &&
          b?.sources !== undefined &&
          card.controller === this.view?.you &&
          !this.candidates.has(`c${card.id}`)
        ) {
          this.toggleSource(card.id);
          return;
        }
        if (this.candidates.has(`c${card.id}`)) this.pick({ card: card.id });
        return;
      }
      case "attack":
        if (this.legal?.attack?.candidates.some((c) => c.card === card.id)) this.toggleAttacker(card.id);
        else this.sheet = card.id;
        return;
      case "block":
        this.tapForBlock(card.id);
        return;
      case "manual":
        this.manualCard = this.manualCard === card.id ? null : card.id;
        return;
      default:
        this.sheet = card.id;
    }
  }

  /** How a card on the table should look right now. */
  markOf(
    card: CardView,
  ):
    | "target"
    | "picked"
    | "source"
    | "preview"
    | "attacker"
    | "can-attack"
    | "blocker"
    | "can-block"
    | "selected"
    | null {
    const b = this.building;
    if (b) {
      if (this.isPicked({ card: card.id })) return "picked";
      if (this.candidates.has(`c${card.id}`)) return "target";
      if (b.sources?.includes(card.id)) return "source";
      if (b.sources === null && b.cast?.preview.includes(card.id)) return "preview";
      return null;
    }
    if (this.legal?.attack) {
      if (this.attackers[card.id]) return "attacker";
      if (this.legal.attack.candidates.some((c) => c.card === card.id)) return "can-attack";
    }
    if (this.legal?.block) {
      if (this.blocks[card.id] !== undefined || this.blocker === card.id) return "blocker";
      if (this.legal.block.candidates.some((c) => c.card === card.id)) return "can-block";
      if (
        this.blocker !== null &&
        this.legal.block.candidates.find((c) => c.card === this.blocker)?.attackers.includes(card.id)
      )
        return "target";
    }
    if (this.view?.combat?.attacks.some((a) => a.card === card.id)) return "attacker";
    if (this.view?.combat?.blocks.some((a) => a.card === card.id)) return "blocker";
    if (this.manualOpen && this.manualCard === card.id) return "selected";
    return null;
  }
}
