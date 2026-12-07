export interface OnboardingFacts {
  /** Distinct lines in the collection store. */
  collectionLines: number;
  /** True once the commanders page has been opened. */
  commandersVisited: boolean;
  /** Saved decks. */
  decks: number;
}

export interface OnboardingStep {
  id: "import" | "commander" | "deck";
  title: string;
  text: string;
  href: string;
  done: boolean;
}

export interface OnboardingState {
  steps: OnboardingStep[];
  doneCount: number;
  allDone: boolean;
  /** The first step still to do, for emphasis. */
  nextId: OnboardingStep["id"] | null;
}

/** Which of the three first-run steps are ticked, from what is stored in the browser. Pure. */
export function onboardingState(f: OnboardingFacts): OnboardingState {
  const hasDeck = f.decks > 0;
  const steps: OnboardingStep[] = [
    {
      id: "import",
      title: "Import your collection",
      text: "Paste a list or upload a CSV. Nothing leaves your browser.",
      href: "/collection/import/",
      done: f.collectionLines > 0,
    },
    {
      id: "commander",
      title: "Pick a commander",
      text: "See which ones you can build now and what the rest would cost.",
      href: "/commanders/",
      // A saved deck proves a commander was picked, even if the page was never opened here.
      done: f.commandersVisited || hasDeck,
    },
    {
      id: "deck",
      title: "Build and check a deck",
      text: "Fill it from your cards, add the cheapest upgrades, then check it.",
      href: "/decks/",
      done: hasDeck,
    },
  ];
  const doneCount = steps.filter((s) => s.done).length;
  return {
    steps,
    doneCount,
    allDone: doneCount === steps.length,
    nextId: steps.find((s) => !s.done)?.id ?? null,
  };
}
