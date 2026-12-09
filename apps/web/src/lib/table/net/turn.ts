/**
 * The owner's TURN relay: reading the pasted server list, carrying it in the invite link, and keeping it in this
 * browser. Paste, link and storage are all untrusted, and all end in `clean`, so only well-formed entries survive.
 */
import { type Literal, readLiteral } from "./literal";

export interface TurnServer {
  urls: string[];
  username: string;
  credential: string;
}

export type PasteResult = { ok: true; servers: TurnServer[] } | { ok: false; message: string };

export type TurnStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const MAX_PASTE = 10_000;
const MAX_URLS = 8;
const MAX_LOGINS = 2;
const MAX_URL_CHARS = 200;
/** Longest relay part of a link that is read; the largest list `clean` keeps encodes to less. */
export const MAX_TURN_PART = 4000;
const STORAGE_KEY = "pod-table-turn";

/** Strict, because a browser throws on an address it cannot read. */
const URL_SHAPE = /^turns?:(?:[A-Za-z0-9.-]+|\[[0-9A-Fa-f:.]+\])(?::(\d{1,5}))?(?:\?transport=(?:udp|tcp))?$/;
/** Printable ASCII without quote or backslash, so encoding never grows it. */
const LOGIN_SHAPE = /^[ !#-[\]-~]{1,256}$/;

const isUrl = (url: unknown): url is string => {
  if (typeof url !== "string" || url.length > MAX_URL_CHARS) return false;
  const match = URL_SHAPE.exec(url);
  const port = Number(match?.[1] ?? 1);
  return match !== null && port >= 1 && port <= 65_535;
};

const isLogin = (text: unknown): text is string => typeof text === "string" && LOGIN_SHAPE.test(text);

interface RawServer {
  urls: unknown;
  username: unknown;
  credential: unknown;
}

/** Keeps relay addresses that have a login, grouped by login so the invite link stays short. */
function clean(raw: readonly RawServer[]): TurnServer[] {
  const servers: TurnServer[] = [];
  const seen = new Set<string>();
  for (const { urls, username, credential } of raw) {
    if (!isLogin(username) || !isLogin(credential)) continue;
    for (const url of Array.isArray(urls) ? urls : [urls]) {
      if (seen.size >= MAX_URLS || !isUrl(url) || seen.has(url)) continue;
      let server = servers.find((s) => s.username === username && s.credential === credential);
      if (!server) {
        if (servers.length >= MAX_LOGINS) continue;
        server = { urls: [], username, credential };
        servers.push(server);
      }
      server.urls.push(url);
      seen.add(url);
    }
  }
  return servers;
}

function fromLiteral(value: Literal): TurnServer[] {
  const inner = value instanceof Map ? (value.get("iceServers") ?? value) : value;
  const items = Array.isArray(inner) ? inner : [inner];
  return clean(
    items
      .filter((item) => item instanceof Map)
      .map((item) => ({
        urls: item.get("urls"),
        username: item.get("username"),
        credential: item.get("credential"),
      })),
  );
}

const fail = (message: string): PasteResult => ({ ok: false, message });

export function parseTurnPaste(text: string): PasteResult {
  if (!text.trim()) return fail("Paste the array first.");
  if (text.length > MAX_PASTE) return fail("That is too long to be a relay's server list.");
  let servers: TurnServer[];
  try {
    servers = fromLiteral(readLiteral(text));
  } catch {
    return fail("Could not read that. Copy the whole array from the relay's dashboard and paste it again.");
  }
  if (!servers.length)
    return fail("No relay login found. The array needs turn: addresses with a username and credential.");
  return { ok: true, servers };
}

// The link carries [[username, credential, url, ...], ...] as base64url. Logins are ASCII, so btoa is enough.

export function encodeTurn(servers: readonly TurnServer[]): string {
  const compact = servers.map((s) => [s.username, s.credential, ...s.urls]);
  return btoa(JSON.stringify(compact)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

/** Empty when the part is missing, oversized or not what `encodeTurn` writes. */
export function decodeTurn(part: string): TurnServer[] {
  if (!part || part.length > MAX_TURN_PART || !/^[A-Za-z0-9_-]+$/.test(part)) return [];
  try {
    const compact: unknown = JSON.parse(atob(part.replaceAll("-", "+").replaceAll("_", "/")));
    if (!Array.isArray(compact)) return [];
    return clean(
      compact.filter(Array.isArray).map(([username, credential, ...urls]: unknown[]) => ({
        urls,
        username,
        credential,
      })),
    );
  } catch {
    return [];
  }
}

/** Reading `localStorage` itself can throw when the browser blocks it. */
function browserStorage(): TurnStorage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

export function loadTurn(storage: TurnStorage | undefined = browserStorage()): TurnServer[] {
  try {
    return decodeTurn(storage?.getItem(STORAGE_KEY) ?? "");
  } catch {
    return [];
  }
}

/** False when the browser would not keep it. */
export function saveTurn(
  servers: readonly TurnServer[],
  storage: TurnStorage | undefined = browserStorage(),
): boolean {
  try {
    storage?.setItem(STORAGE_KEY, encodeTurn(servers));
    return storage !== undefined;
  } catch {
    return false;
  }
}

export function removeTurn(storage: TurnStorage | undefined = browserStorage()): void {
  try {
    storage?.removeItem(STORAGE_KEY);
  } catch {
    // Blocked storage holds nothing to remove.
  }
}

/**
 * Whether this browser takes the list; one it refuses must not be used. Without WebRTC there is nothing to ask, and the
 * connection reports that itself.
 */
export function browserAccepts(servers: TurnServer[]): boolean {
  if (typeof RTCPeerConnection === "undefined") return true;
  try {
    new RTCPeerConnection({ iceServers: servers }).close();
    return true;
  } catch {
    return false;
  }
}

/** Host names for showing which relay is set; never the login. */
export const turnHosts = (servers: readonly TurnServer[]): string =>
  [
    ...new Set(servers.flatMap((s) => s.urls).map((url) => url.replace(/^turns?:|(:\d+)?(\?.*)?$/g, ""))),
  ].join(", ");
