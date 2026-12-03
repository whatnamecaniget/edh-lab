export interface ManaSymbol {
  /** mana-font class suffix, e.g. "w", "2b", "gp". */
  cls: string;
  /** Rules-text name, e.g. "W/U". */
  name: string;
}

/** Parse a Scryfall mana cost like "{2}{W/U}{G/P}" into mana-font symbols. */
export function parseManaCost(cost: string): ManaSymbol[] {
  const out: ManaSymbol[] = [];
  for (const m of cost.matchAll(/\{([^}]+)\}/g)) {
    const name = m[1] ?? "";
    out.push({ cls: name.replaceAll("/", "").toLowerCase(), name });
  }
  return out;
}
