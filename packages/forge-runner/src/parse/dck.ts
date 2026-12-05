/**
 * Commander names from a Forge `.dck` file (`[Commander]` section, lines `qty Name` or `qty Name|SET`), for
 * `parseGameLog`'s `commanders` option.
 */
export function commandersFromDck(dck: string): string[] {
  const out: string[] = [];
  let inCommander = false;
  for (const raw of dck.split(/\r?\n/)) {
    const line = raw.trim();
    const section = /^\[(.+)\]$/.exec(line);
    if (section?.[1]) {
      inCommander = section[1].toLowerCase() === "commander";
      continue;
    }
    if (!inCommander || line === "") continue;
    const m = /^(?:\d+\s+)?([^|]+?)(?:\|.*)?$/.exec(line);
    if (m?.[1]) out.push(m[1]);
  }
  return out;
}
