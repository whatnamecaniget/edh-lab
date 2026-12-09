import { afterEach, describe, expect, it, vi } from "vitest";
import {
  browserAccepts,
  decodeTurn,
  encodeTurn,
  loadTurn,
  MAX_TURN_PART,
  parseTurnPaste,
  removeTurn,
  saveTurn,
  type TurnServer,
  turnHosts,
} from "./turn";

// Made-up logins and a made-up host: no real relay login belongs in the repo.
const URLS = [
  "turn:relay.example.test:80",
  "turn:relay.example.test:80?transport=tcp",
  "turn:relay.example.test:443",
  "turns:relay.example.test:443?transport=tcp",
];
const SERVERS: TurnServer[] = [{ urls: URLS, username: "test-user", credential: "test/pass+1=" }];

const entry = (url: string) => `      {
        urls: "${url}",
        username: "test-user",
        credential: "test/pass+1=",
      },
`;
/** Shaped like what the dashboard copies: a JavaScript literal, unquoted keys, trailing commas. */
const DASHBOARD = `[
      {
        urls: "stun:stun.relay.example.test:80",
      },
${URLS.map(entry).join("")}  ]`;

const servers = (text: string) => {
  const result = parseTurnPaste(text);
  return result.ok ? result.servers : result.message;
};
const one = (fields: string) => servers(`[{ ${fields} }]`);
const login = 'username: "u", credential: "c"';

describe("relay paste", () => {
  it.each([
    ["the array alone", DASHBOARD],
    ["an iceServers: line with a trailing comma", `iceServers: ${DASHBOARD},`],
    ["an object wrapper", `{ iceServers: ${DASHBOARD} }`],
    ["a declaration", `const iceServers = ${DASHBOARD};`],
    ["comments and single quotes", `// my relay\n${DASHBOARD.replaceAll('"', "'")} /* end */`],
  ])("reads %s", (_, text) => expect(servers(text)).toEqual(SERVERS));

  it.each([
    [
      "the documented RTCPeerConnection snippet",
      `var myPeerConnection = new RTCPeerConnection({\n  iceServers: ${DASHBOARD},\n});`,
    ],
    [
      "a snippet whose comment mentions iceServers:",
      `// iceServers: below\nrtc({ iceServers: ${DASHBOARD} })`,
    ],
  ])("reads %s", (_, text) => expect(servers(text)).toEqual(SERVERS));

  it("reads one value after iceServers and nothing else, without evaluating", () => {
    const globals = globalThis as { __pwned?: boolean };
    expect(servers(`f(globalThis.__pwned = true); x({ iceServers: ${DASHBOARD} }); \``)).toEqual(SERVERS);
    expect(servers("new RTCPeerConnection({ iceServers: servers() })")).toMatch(/Could not read that/);
    expect(globals.__pwned).toBeUndefined();
  });

  it("reads plain JSON with urls as a list", () => {
    const json = JSON.stringify({
      iceServers: [{ urls: URLS, username: "test-user", credential: "test/pass+1=" }],
    });
    expect(servers(json)).toEqual(SERVERS);
  });

  it("keeps only turn and turns addresses that have a login", () => {
    expect(
      servers(`[{ urls: ["stun:a.test:3478", "turn:a.test:3478", "https://a.test"], ${login} }]`),
    ).toEqual([{ urls: ["turn:a.test:3478"], username: "u", credential: "c" }]);
    for (const fields of [
      'urls: "turn:a.test"',
      'urls: "turn:a.test", username: "u"',
      'urls: "turn:a.test", username: "", credential: "c"',
      'urls: "turn:a.test", username: 1, credential: "c"',
      `urls: "stun:a.test", ${login}`,
    ])
      expect(one(fields)).toMatch(/No relay login found/);
  });

  it.each([
    "turn:",
    "turn:a b.test",
    "turn:user@a.test",
    "turn://a.test",
    "turn:a.test:99999",
    "turn:a.test:80?transport=sctp",
    `turn:${"a".repeat(300)}.test`,
  ])("drops the address %j, which a browser would refuse", (url) =>
    expect(one(`urls: "${url}", ${login}`)).toMatch(/No relay login found/),
  );

  it("drops a login that is too long", () => {
    const long = "x".repeat(257);
    expect(one(`urls: "turn:a.test", username: "${long}", credential: "c"`)).toMatch(/No relay login found/);
    expect(one(`urls: "turn:a.test", username: "u", credential: "${long}"`)).toMatch(/No relay login found/);
  });

  it("caps the number of addresses and logins", () => {
    const many = Array.from({ length: 20 }, (_, i) => ({
      urls: `turn:a${i}.test`,
      username: "u",
      credential: "c",
    }));
    expect((servers(JSON.stringify(many)) as TurnServer[])[0]?.urls).toHaveLength(8);
    const logins = many.map((s, i) => ({ ...s, username: `u${i}` }));
    expect(servers(JSON.stringify(logins))).toHaveLength(2);
  });

  it.each([
    ["", /Paste the array first/],
    ["   ", /Paste the array first/],
    ["hello", /Could not read that/],
    ["[{ urls: ", /Could not read that/],
    [`${DASHBOARD} alert(1)`, /Could not read that/],
    ["[".repeat(500), /Could not read that/],
    ["x".repeat(20_000), /too long/],
    ["[]", /No relay login found/],
  ])("explains %j plainly", (text, message) => expect(servers(text)).toMatch(message));

  it("never evaluates the text", () => {
    const globals = globalThis as { __pwned?: boolean };
    for (const text of [
      "(globalThis.__pwned = true)",
      "[{ urls: (globalThis.__pwned = true) }]",
      // biome-ignore lint/suspicious/noTemplateCurlyInString: the pasted text itself holds a template string.
      "[{ urls: `${globalThis.__pwned = true}` }]",
    ])
      expect(parseTurnPaste(text).ok).toBe(false);
    expect(globals.__pwned).toBeUndefined();
  });

  it("is not confused by a __proto__ key", () => {
    expect(servers('[{ __proto__: { urls: "turn:a.test", username: "u", credential: "c" } }]')).toMatch(
      /No relay login found/,
    );
  });
});

describe("relay in the invite link", () => {
  it("round-trips as URL-safe text", () => {
    const part = encodeTurn(SERVERS);
    expect(part).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeTurn(part)).toEqual(SERVERS);
  });

  it("keeps the largest accepted relay within the cap", () => {
    const largest = ["u", "v"].map((c, i) => ({
      urls: [0, 1, 2, 3].map((n) => `turn:${"a".repeat(180)}${i}${n}:443`),
      username: c.repeat(256),
      credential: c.repeat(256),
    }));
    const kept = servers(JSON.stringify(largest)) as TurnServer[];
    expect(kept.flatMap((s) => s.urls)).toHaveLength(8);
    expect(encodeTurn(kept).length).toBeLessThanOrEqual(MAX_TURN_PART);
    expect(decodeTurn(encodeTurn(kept))).toEqual(kept);
  });

  const b64 = (text: string) => btoa(text).replaceAll("=", "");
  it.each([
    "",
    "!!!",
    "a",
    b64("not json"),
    b64('{"a":1}'),
    b64("[null]"),
    b64('[["u","c","stun:a.test"]]'),
    b64('[["u","c",5]]'),
    "A".repeat(MAX_TURN_PART + 4),
  ])("ignores malformed part %#", (part) => expect(decodeTurn(part)).toEqual([]));
});

describe("saved relay", () => {
  const memory = () => {
    const data = new Map<string, string>();
    return {
      data,
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    };
  };

  it("saves, loads and removes", () => {
    const store = memory();
    expect(loadTurn(store)).toEqual([]);
    expect(saveTurn(SERVERS, store)).toBe(true);
    expect(loadTurn(store)).toEqual(SERVERS);
    removeTurn(store);
    expect(loadTurn(store)).toEqual([]);
    expect(store.data.size).toBe(0);
  });

  it("copes with storage that is missing, blocked or tampered with", () => {
    const blocked = () => {
      throw new Error("blocked");
    };
    const store = { getItem: blocked, setItem: blocked, removeItem: blocked };
    expect(loadTurn(store)).toEqual([]);
    expect(saveTurn(SERVERS, store)).toBe(false);
    expect(() => removeTurn(store)).not.toThrow();
    expect(loadTurn(undefined)).toEqual([]);
    const bad = memory();
    bad.data.set("pod-table-turn", "{nope");
    expect(loadTurn(bad)).toEqual([]);
  });

  it("names the relay's host without the login", () => {
    expect(turnHosts(SERVERS)).toBe("relay.example.test");
  });
});

describe("relay the browser refuses", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("is told apart by trying it", () => {
    let closed = 0;
    vi.stubGlobal(
      "RTCPeerConnection",
      class {
        constructor(config: RTCConfiguration) {
          if (config.iceServers?.[0]?.username === "bad") throw new SyntaxError("bad ICE server");
        }
        close() {
          closed++;
        }
      },
    );
    expect(browserAccepts(SERVERS)).toBe(true);
    expect(closed).toBe(1);
    expect(browserAccepts([{ urls: ["turn:a.test"], username: "bad", credential: "c" }])).toBe(false);
  });

  it("is not claimed where there is no WebRTC at all", () => {
    vi.stubGlobal("RTCPeerConnection", undefined);
    expect(browserAccepts(SERVERS)).toBe(true);
  });
});
