// Pure helpers for the owner-intake workflow. Issue text is data: it is only ever
// written to files, never executed, never interpolated into a shell command.

export const MAX_BULLET_BODY = 1500;
export const MAX_DECK_BYTES = 200_000;

/** True only when the issue author is exactly the repository owner. */
export function isOwner(author, owner) {
  return (
    typeof author === "string" &&
    author !== "" &&
    typeof owner === "string" &&
    author.toLowerCase() === owner.toLowerCase()
  );
}

/** Accepts a JSON array ('["a","b"]') or a comma list ('a,b'); returns lowercase names. */
export function parseLabels(raw) {
  let list = [];
  const text = String(raw ?? "").trim();
  if (text.startsWith("[")) {
    try {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) list = parsed;
    } catch {
      list = [];
    }
  } else if (text) {
    list = text.split(",");
  }
  return [...new Set(list.map((l) => String(l).trim().toLowerCase()).filter(Boolean))];
}

/** Which actions the labels ask for, in a fixed order. */
export function chooseActions(labels) {
  const set = new Set(labels);
  return ["feedback", "deck"].filter((a) => set.has(a));
}

export function slugify(title, fallback = "deck") {
  const slug = String(title ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
  return slug || fallback;
}

/** Collapse any whitespace (including newlines) so text cannot start a heading or list. */
export function oneLine(text) {
  return String(text ?? "")
    .replace(/\r/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function issueMarker(number) {
  return `(issue #${number})`;
}

export function formatFeedbackBullet({ number, title, body }) {
  const t = oneLine(title);
  let b = oneLine(body);
  if (b.length > MAX_BULLET_BODY) b = `${b.slice(0, MAX_BULLET_BODY).trimEnd()}...`;
  const text = b ? `${t}: ${b}` : t;
  return `- ${text} ${issueMarker(number)}`;
}

/**
 * Append a bullet at the end of the `## New` section. Creates the section if missing.
 * Returns { text, added }; added is false when this issue is already recorded.
 */
export function appendFeedback(markdown, bullet, number) {
  const md = String(markdown ?? "").replace(/\r\n/g, "\n");
  if (md.includes(issueMarker(number))) return { text: md, added: false };
  const lines = md.split("\n");
  const start = lines.findIndex((l) => /^##\s+New\s*$/i.test(l));
  if (start === -1) {
    const sep = md.endsWith("\n") || md === "" ? "" : "\n";
    return { text: `${md}${sep}\n## New\n\n${bullet}\n`, added: true };
  }
  let end = lines.findIndex((l, i) => i > start && /^##\s/.test(l));
  if (end === -1) end = lines.length;
  let last = end - 1;
  while (last > start && lines[last]?.trim() === "") last--;
  const out = [...lines.slice(0, last + 1)];
  if (last === start) out.push("");
  out.push(bullet);
  const rest = lines.slice(end);
  if (rest.length > 0) out.push("", ...rest);
  else out.push("");
  return { text: out.join("\n").replace(/\n{3,}/g, "\n\n"), added: true };
}

/** Normalise a deck body for writing to disk. */
export function formatDeck(body) {
  const text = String(body ?? "")
    .replace(/\r\n?/g, "\n")
    .trim();
  return text ? `${text}\n` : "";
}

/** Choose a deck file name that does not collide with `exists`. */
export function deckFileName(title, number, exists) {
  const slug = slugify(title, `deck-${number}`);
  const first = `${slug}.txt`;
  return exists(first) ? `${slug}-${number}.txt` : first;
}
