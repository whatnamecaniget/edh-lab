import { type CategoryId, COLOUR_NAMES, categoryOf, type Deck, type DeckCard } from "./deckdata";

/**
 * A SAMPLE play guide, written by rule from the deck list so that what it says is true of that deck: the cards it
 * names are the deck's own, the numbers are counted or worked out from the list. In the product the guide is written
 * by Claude from the deck and its simulations (PLAN.md F13), and checked the same way: every card it names must be in
 * the deck (see `checkGuide`). No drawing code in here.
 */

/** A run of plain text, or the name of a card of the deck (`card`), with its category's tint. */
export interface GuideSegment {
  text: string;
  card?: string;
  tone?: string;
}
export interface GuideItem {
  /** A turn's heading ("Turns 1 to 2"), where the section is a sequence of turns. */
  label?: string;
  /** In the card notes: the card the note is about. */
  card?: string;
  tone?: string;
  parts: GuideSegment[];
}
export interface GuideSection {
  id: string;
  title: string;
  /** Its name in the index. */
  short: string;
  kind: "text" | "list" | "turns" | "cards";
  items: GuideItem[];
}
export interface DeckGuide {
  about: string;
  sections: GuideSection[];
}

type Bit = string | DeckCard | Bit[];

/** Text and cards in a row. A card can only get in as a DeckCard, so a name the deck does not have cannot be written. */
function say(...bits: Bit[]): GuideSegment[] {
  const out: GuideSegment[] = [];
  const walk = (b: Bit) => {
    if (Array.isArray(b)) b.forEach(walk);
    else if (typeof b === "string") {
      const last = out[out.length - 1];
      if (last && !last.card) last.text += b;
      else if (b) out.push({ text: b });
    } else out.push({ text: b.card.n, card: b.card.n, tone: categoryOf(b.category).css });
  };
  bits.forEach(walk);
  return out;
}

/** "A", "A and B", "A, B and C". */
function listed(cards: DeckCard[], last = "and"): Bit[] {
  return cards.flatMap((c, i) => (i === 0 ? [c] : [i === cards.length - 1 ? ` ${last} ` : ", ", c]));
}

/** The chance of each count of lands among `drawn` cards of a library of `size` with `lands` lands in it. */
export function landOdds(lands: number, size: number, drawn: number): number[] {
  const choose = (n: number, k: number) => {
    if (k < 0 || k > n) return 0;
    let v = 1;
    for (let i = 1; i <= k; i++) v = (v * (n - k + i)) / i;
    return v;
  };
  const all = choose(size, drawn);
  return Array.from(
    { length: drawn + 1 },
    (_, k) => (choose(lands, k) * choose(size - lands, drawn - k)) / all,
  );
}

const pct = (v: number) => `${Math.round(v * 100)}%`;
const sum = (p: number[], from: number, to: number) => p.slice(from, to + 1).reduce((a, b) => a + b, 0);

export function deckGuide(d: Deck): DeckGuide {
  const cmd = d.commander;
  const of = (id: CategoryId) => (d.categories.find((c) => c.id === id)?.cards ?? []).filter((c) => !c.basic);
  const byRank = (list: DeckCard[]) => [...list].sort((a, b) => a.card.r - b.card.r);
  const byCost = (list: DeckCard[]) => [...list].sort((a, b) => a.mv - b.mv || a.card.r - b.card.r);
  const ramp = byRank(of("ramp"));
  const draw = byRank(of("draw"));
  const removal = byRank(of("removal"));
  const wipes = byRank(of("wipes"));
  const tutors = byRank(of("tutors"));
  const creatures = of("creatures");
  const cheapRamp = byCost(ramp).filter((c) => c.mv <= 2);
  const earlyDraw = byCost(draw).filter((c) => c.mv <= 4);
  const instants = removal.filter((c) => c.type === "Instant");
  const spells = d.cards.filter((c) => !c.land);
  const finishers = [...(creatures.length ? creatures : spells)]
    .sort((a, b) => b.mv - a.mv || a.card.r - b.card.r)
    .slice(0, 2);
  const lands = d.counts.lands;
  // the commander waits in the command zone: hands are drawn from the other 99
  const library = d.counts.cards - 1;
  const seven = landOdds(lands, library, 7);
  const mean = (7 * lands) / library;
  const heavy = d.averageMv >= 3.3;
  const names = [...cmd.colours].map((k) => COLOUR_NAMES[k] ?? k);
  const colours = names.length
    ? names.length === 1
      ? names[0]
      : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`
    : "colourless";
  const mv = cmd.mv;
  const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

  // ---- game plan
  const plan: GuideItem[] = [
    {
      parts: say(
        cmd,
        ` leads this ${colours} deck: ${count(d.counts.creatures, "creature")}, ${count(ramp.length, "ramp card")} and `,
        `${count(draw.length, "source", "sources")} of extra cards.`,
      ),
    },
    {
      parts:
        d.counts.creatures >= 22
          ? say(
              "It wins on the board. Build mana in the first turns, land your commander, then keep adding creatures until ",
              listed(finishers, "or"),
              " ends the game.",
            )
          : tutors.length >= 5
            ? say(
                "It is a toolbox. Build mana, then let ",
                listed(tutors.slice(0, 2)),
                tutors.length > 1 ? " find" : " finds",
                " the card the table calls for; ",
                listed(finishers, "or"),
                " closes it out.",
              )
            : say(
                "It plays a patient game. Build mana, answer what matters, and turn the corner with ",
                listed(finishers, "or"),
                ".",
              ),
    },
  ];
  if (ramp.length && draw.length)
    plan.push({
      parts: say(
        "The early turns belong to ",
        listed(ramp.slice(0, 2)),
        "; ",
        draw[0],
        draw.length > 1 ? " keeps your hand full." : " is your one way to refill, so protect it.",
      ),
    });

  // ---- opening hand
  const hand: GuideItem[] = [
    {
      parts: say(
        `With ${lands} lands among ${library} cards, an opening seven holds ${mean.toFixed(1)} lands on average, `,
        `and ${pct(sum(seven, 2, 4))} of hands have 2 to 4.`,
      ),
    },
    {
      parts: say(
        heavy
          ? `Keep 4 lands when you can: this list is heavy (average mana value ${d.averageMv.toFixed(1)}). 3 lands and a ramp card is also a keep.`
          : `Keep 3 or 4 lands and something to do by turn 3. At an average mana value of ${d.averageMv.toFixed(1)}, 3 lands is enough to start.`,
      ),
    },
    {
      parts: cheapRamp.length
        ? say(
            "Keep 2 lands only with cheap ramp in hand, such as ",
            listed(cheapRamp.slice(0, 2), "or"),
            ", and only if the rest is cheap.",
          )
        : say("This list has no ramp under 3 mana, so a hand of 2 lands is a mulligan."),
    },
  ];
  if (draw.length)
    hand.push({
      parts: say("5 lands is a keep with a way to draw, such as ", byCost(draw)[0], "."),
    });
  hand.push({
    parts: say(
      `Mulligan 0, 1, 6 or 7 lands. That is ${pct(sum(seven, 0, 1) + sum(seven, 6, 7))} of opening hands, so do not be afraid of it.`,
    ),
  });

  // ---- key turns
  const turns: GuideItem[] = [];
  // a cheap commander is cast at once, not in the middle turns
  const early: Bit[] =
    mv <= 2
      ? [" ", cmd, ` costs ${mv} mana: cast it as soon as you can, while it still has time to matter.`]
      : [];
  turns.push({
    label: "Turns 1 to 2",
    parts: cheapRamp.length
      ? say("Land, then ", listed(cheapRamp.slice(0, 2), "or"), ". Mana first; the spells come later.", early)
      : say("Land each turn. Nothing in this list ramps before turn 3, so do not miss a drop.", early),
  });
  const midDraw = earlyDraw.filter((c) => c.mv >= 2).slice(0, 2);
  turns.push({
    label: "Turns 3 to 4",
    parts: say(
      mv > 2 && mv <= 4
        ? [cmd, ` costs ${mv} mana: cast it here if it will do something before it is answered. `]
        : [],
      midDraw.length ? [listed(midDraw, "or"), " refills your hand. "] : [],
      removal.length ? ["Keep ", byCost(removal)[0], " for the first card that truly threatens you."] : [],
      !(mv > 2 && mv <= 4) && !midDraw.length && !removal.length
        ? "Add to the board and keep making land drops."
        : [],
    ),
  });
  turns.push({
    label: "Turns 5 to 6",
    parts: say(
      mv > 4 ? [cmd, ` comes down around now (${mv} mana). `] : "Commit to the board. ",
      instants.length ? ["Leave mana up for ", instants[0], " when you can. "] : [],
      wipes.length ? ["If you are behind, ", wipes[0], " resets the table."] : [],
    ),
  });
  turns.push({
    label: "Turn 7 and on",
    parts: say(
      tutors.length ? [tutors[0], " finds what you are missing. "] : [],
      listed(finishers, "and"),
      finishers.length > 1 ? " close the game." : " closes the game.",
      d.simulated
        ? ` In the Lab this list wins on turn ${d.simulated.medianKillTurn} in the median game against an empty table.`
        : "",
    ),
  });

  // ---- tips and tricks
  const twelve = landOdds(lands, library, 12);
  const tips: GuideItem[] = [];
  tips.push({
    parts:
      ramp.length && draw.length
        ? say(
            "Play your land first every turn. With 2 or 3 mana, ramp before you draw: ",
            (cheapRamp[0] ?? ramp[0]) as DeckCard,
            " now makes ",
            draw[0],
            " easier to follow.",
          )
        : say("Play your land first every turn, before any spell: it never gives anything away."),
  });
  tips.push({
    parts: removal.length
      ? say(
          "Hold ",
          listed(removal.slice(0, 2)),
          ` for the card that would beat you, not the first creature you see. This list has ${count(removal.length, "removal card")}.`,
        )
      : wipes.length
        ? say(
            "This list has no spot removal. Answer a threat with ",
            wipes[0],
            " or by ending the game first.",
          )
        : say("This list has no removal at all. Your answer to every threat is to be faster."),
  });
  tips.push({
    parts: wipes.length
      ? say(
          wipes[0],
          ` is best when you are behind, or when you can rebuild first. You have ${count(d.counts.creatures, "creature")} of your own: count what you lose.`,
        )
      : say(
          "There is no board wipe here, so do not fall behind on the table: trade early and keep blockers.",
        ),
  });
  tips.push({
    parts: say(
      cmd,
      ` costs 2 more each time it is cast from the command zone. The second cast is ${mv + 2} mana, the third ${mv + 4}: cast it when it does something at once.`,
    ),
  });
  if (tutors.length)
    tips.push({
      parts: say(
        "Decide what you need before you cast ",
        tutors[0],
        ": a land when short on mana, an answer when someone is ahead, a finisher only when the way is clear.",
      ),
    });
  tips.push({
    parts: say(
      `Keep making land drops. Even with ${lands} lands, ${pct(sum(twelve, 0, 4))} of games have fewer than 5 lands in the first 12 cards (turn 5).`,
    ),
  });
  if (draw.length > 1)
    tips.push({
      parts: say("Use ", byCost(draw)[0], " early. Cards drawn on turn 3 find the lands for turn 6."),
    });

  // ---- watch out for
  const watch: GuideItem[] = [
    {
      parts: say(
        `Emptying your hand into one board wipe. With ${count(d.counts.creatures, "creature")} in the list, keep one or two back once you are ahead.`,
      ),
    },
    {
      parts: tutors.length
        ? say("Spending ", tutors[0], " on a finisher on turn 4. It is better spent on what you lack.")
        : say(
            "Keeping a hand for its best card. A slow seven with one great spell loses to an ordinary hand that curves out.",
          ),
    },
    {
      parts: say("Recasting ", cmd, ` into open mana for ${mv + 2} or more, when a cheaper play would do.`),
    },
  ];

  // ---- card notes: the ten that matter most, a few from every role
  const noted: DeckCard[] = [cmd];
  const note = (list: DeckCard[], n: number) => {
    for (const c of list) {
      if (n <= 0 || noted.length >= 10) return;
      if (noted.includes(c)) continue;
      noted.push(c);
      n--;
    }
  };
  note(ramp, 2);
  note(draw, 2);
  note(removal, 2);
  note(wipes, 1);
  note(tutors, 1);
  note(finishers, 1);
  note(byRank(spells), 10);
  const noteFor = (c: DeckCard): string => {
    const at = `${c.mv} mana`;
    if (c === cmd) return `Your commander, ${at}. Plan the turn you cast it.`;
    switch (c.category) {
      case "ramp":
        return c.mv <= 2
          ? `Ramp for ${at}. Best in the first two turns, still fine later.`
          : `Ramp for ${at}. Puts you a turn ahead from there on.`;
      case "draw":
        return `Extra cards for ${at}. Cast it when it does not cost you a blocker.`;
      case "removal":
        return c.type === "Instant"
          ? `Instant removal, ${at}. Hold it for a real threat.`
          : `Removal, ${at}, on your own turn. Use it before you attack.`;
      case "wipes":
        return `Board wipe, ${at}. Your reset when you are behind.`;
      case "tutors":
        return `Finds another card for ${at}. Know what you want first.`;
      case "creatures":
        return finishers.includes(c)
          ? `One of your biggest plays at ${at}. The game often ends here.`
          : `A much played creature at ${at}. Good on curve.`;
      default:
        return `A much played ${c.type.toLowerCase()} at ${at}.`;
    }
  };
  const cards: GuideItem[] = noted.map((c) => ({
    card: c.card.n,
    tone: categoryOf(c.category).css,
    parts: say(noteFor(c)),
  }));

  return {
    about:
      "A sample guide, written by rule from the deck list. In the product, Claude writes it from the deck and its simulations.",
    sections: [
      { id: "plan", title: "Game plan", short: "Plan", kind: "text", items: plan },
      { id: "hand", title: "Opening hand", short: "Opening", kind: "list", items: hand },
      { id: "turns", title: "Key turns", short: "Turns", kind: "turns", items: turns },
      { id: "tips", title: "Tips and tricks", short: "Tips", kind: "list", items: tips },
      { id: "watch", title: "Watch out for", short: "Watch out", kind: "list", items: watch },
      { id: "cards", title: "Card notes", short: "Cards", kind: "cards", items: cards },
    ],
  };
}

/** The card names a guide uses that are not in the deck: none, for a guide that may be shown. */
export function checkGuide(d: Deck, g: DeckGuide): string[] {
  const has = new Set([d.commander, ...d.cards].map((c) => c.card.n));
  const used = g.sections.flatMap((s) =>
    s.items.flatMap((it) => [it.card, ...it.parts.map((p) => p.card)]).filter((n): n is string => !!n),
  );
  return [...new Set(used.filter((n) => !has.has(n)))];
}
