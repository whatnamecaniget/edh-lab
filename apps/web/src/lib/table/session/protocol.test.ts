import { describe, expect, it } from "vitest";
import { createHostKey, createSigner, verifyProof } from "./auth";
import { createBucket } from "./limits";
import { cleanName, PROTOCOL, parseGuestMessage, parseHostMessage, toParts } from "./protocol";
import { fromBase64Url, plainJson, sameSecret, toBase64Url, wireSize } from "./wire";

const v = PROTOCOL;

describe("guest messages", () => {
  it("rebuild only known fields: a forged allowed, seat or actor never gets through", () => {
    const m = parseGuestMessage({
      v,
      t: "intent",
      id: "a1",
      intent: { type: "draw" },
      allowed: true,
      seat: 0,
      actor: 0,
    });
    expect(m).toEqual({ v, t: "intent", id: "a1", intent: { type: "draw" } });
  });

  it("refuse wrong versions, ids, types and sizes", () => {
    const bad: unknown[] = [
      undefined,
      "x",
      [],
      { v: 1, t: "chat", id: "a", text: "hi" },
      { v, t: "nope", id: "a" },
      { v, t: "chat", id: "a b", text: "hi" },
      { v, t: "chat", id: "a".repeat(41), text: "hi" },
      { v, t: "chat", id: "a", text: "" },
      { v, t: "chat", id: "a", text: "x".repeat(201) },
      { v, t: "ready", id: "a", ready: "yes" },
      { v, t: "hello", id: "a", name: "x", token: "short" },
      { v, t: "who", nonce: "short" },
      { v, t: "vote", id: "a", request: "r", yes: 1 },
      { v, t: "deck", id: "a", deck: { name: "d", text: "x".repeat(20_001), picks: [] } },
      { v, t: "deck", id: "a", deck: { name: "d", text: "", picks: ["a", "b", "c"] } },
      { v, t: "intent", id: "a", intent: { n: Number.NaN } },
      { v, t: "intent", id: "a", intent: () => 1 },
    ];
    for (const raw of bad) expect(parseGuestMessage(raw), JSON.stringify(raw) ?? String(raw)).toBeNull();
  });

  it("keep names as plain one-line text", () => {
    expect(cleanName(` Ann${String.fromCharCode(0x202e)}${String.fromCharCode(10)}Lee `)).toBe("Ann Lee");
    expect(cleanName("x".repeat(40))).toHaveLength(32);
    expect(cleanName(String.fromCharCode(7))).toBeNull();
    expect(parseGuestMessage({ v, t: "hello", id: "a", name: 5, token: null })).toEqual({
      v,
      t: "hello",
      id: "a",
      name: "",
      token: null,
    });
  });
});

describe("host messages", () => {
  it("check rooms, lines and requests field by field", () => {
    const room = {
      phase: "lobby",
      you: 1,
      seats: [],
      trusted: false,
      allowIllegal: false,
      eliminated: [],
      over: false,
      winners: [],
    };
    expect(parseHostMessage({ v, t: "room", room })).toEqual({ v, t: "room", room });
    expect(parseHostMessage({ v, t: "room", room: { ...room, you: 9 } })).toBeNull();
    expect(parseHostMessage({ v, t: "chat", line: { n: 1, seat: 1, text: "hi", at: 2 } })).not.toBeNull();
    expect(parseHostMessage({ v, t: "chat", line: { n: 1, seat: null, text: "hi", at: 2 } })).toBeNull();
    expect(parseHostMessage({ v, t: "log", line: { n: 1, seat: null, text: "hi", at: 2 } })).not.toBeNull();
    expect(parseHostMessage({ v, t: "request", request: null })).toEqual({ v, t: "request", request: null });
    expect(
      parseHostMessage({ v, t: "request", request: { id: "x", by: 1, kind: "steal", votes: [] } }),
    ).toBeNull();
    expect(parseHostMessage({ v, t: "full", seq: 1, view: [1] })).toBeNull();
    expect(parseHostMessage({ v, t: "ack", re: "a", ok: false, error: "x".repeat(99) })).toMatchObject({
      error: "x".repeat(40),
    });
  });
});

describe("a refusal's rule number and sentence", () => {
  it("CR 701.15b: the ack carries the engine's rule number and sentence; a malformed number is dropped", () => {
    expect(
      parseHostMessage({
        v,
        t: "ack",
        re: "a",
        ok: false,
        error: "attack",
        cr: "701.15b",
        message: "Goaded creatures must attack.",
      }),
    ).toMatchObject({ error: "attack", cr: "701.15b", message: "Goaded creatures must attack." });
    const bad = parseHostMessage({
      v,
      t: "ack",
      re: "a",
      ok: false,
      error: "attack",
      cr: "<script>",
      message: "y".repeat(500),
    });
    expect(bad).toMatchObject({ message: "y".repeat(200) });
    expect(bad).not.toHaveProperty("cr");
  });
});

describe("long host messages", () => {
  it("go in parts that rebuild the message, and bad parts are refused", () => {
    const view = { cards: Array.from({ length: 400 }, (_, i) => ({ id: i, name: `Card "${i}" é` })) };
    const parts = toParts({ v, t: "full", seq: 1, view }, () => "p1");
    expect(parts.length).toBeGreaterThan(1);
    for (const p of parts) {
      expect(new TextEncoder().encode(JSON.stringify(p)).length).toBeLessThanOrEqual(32 * 1024);
      expect(parseHostMessage(JSON.parse(JSON.stringify(p)))).toEqual(p);
    }
    const text = parts.map((p) => (p.t === "part" ? p.data : "")).join("");
    expect(JSON.parse(text)).toEqual({ v, t: "full", seq: 1, view });
    expect(toParts({ v, t: "ended" }, () => "p2")).toEqual([{ v, t: "ended" }]);
    expect(parseHostMessage({ v, t: "part", id: "p", i: 2, n: 2, data: "" })).toBeNull();
    expect(parseHostMessage({ v, t: "part", id: "p", i: 0, n: 2, data: "x".repeat(8001) })).toBeNull();
    expect(parseHostMessage({ v, t: "part", id: "p", i: 0, n: 9999, data: "" })).toBeNull();
  });
});

describe("wire", () => {
  it("copies plain JSON within limits and refuses the rest", () => {
    expect(plainJson({ a: [1, "b", null, true] })).toEqual({ a: [1, "b", null, true] });
    expect(plainJson({ a: new Date() })).toBeNull();
    expect(plainJson(JSON.parse('{"__proto__":{"x":1}}'))).toBeNull();
    expect(plainJson({ constructor: 1 })).toEqual({ constructor: 1 });
    expect(plainJson(Array.from({ length: 2000 }, () => 1))).toBeNull();
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    expect(plainJson(cyclic)).toBeNull();
    expect(wireSize(cyclic)).toBeNull();
    expect(wireSize({ a: 1 })).toBe(7);
  });

  it("round-trips base64url and compares secrets", () => {
    const bytes = Uint8Array.from([0, 250, 251, 255, 62, 63]);
    expect(fromBase64Url(toBase64Url(bytes))).toEqual(bytes);
    expect(fromBase64Url("a+b")).toBeNull();
    expect(sameSecret("abc", "abc")).toBe(true);
    expect(sameSecret("abc", "abd")).toBe(false);
    expect(sameSecret("abc", "abcd")).toBe(false);
  });

  it("limits a burst, then refills with time", () => {
    const bucket = createBucket(3, 1);
    expect([0, 0, 0, 0].map((t) => bucket.take(t))).toEqual([true, true, true, false]);
    expect(bucket.take(999)).toBe(false);
    expect(bucket.take(1000)).toBe(true);
  });
});

describe("host proof", () => {
  it("verifies the host's signature for this room, this nonce and this peer only", async () => {
    const key = await createHostKey();
    const other = await createHostKey();
    const n = "n".repeat(22);
    const sig = await createSigner(key, "room-1")(n, "peer-a");
    expect(await verifyProof(key.publicKey, "room-1", n, "peer-a", sig)).toBe(true);
    expect(await verifyProof(key.publicKey, "room-2", n, "peer-a", sig)).toBe(false);
    expect(await verifyProof(key.publicKey, "room-1", "m".repeat(22), "peer-a", sig)).toBe(false);
    expect(await verifyProof(key.publicKey, "room-1", n, "peer-b", sig)).toBe(false);
    expect(await verifyProof(key.publicKey, "room-1", n, "", sig)).toBe(false);
    expect(await verifyProof(other.publicKey, "room-1", n, "peer-a", sig)).toBe(false);
    expect(await verifyProof("garbage", "room-1", n, "peer-a", sig)).toBe(false);
    expect(await verifyProof(key.publicKey, "room-1", n, "peer-a", "AAAA")).toBe(false);
  });

  it("keeps the private key unexportable, and the public key fits the invite link", async () => {
    const key = await createHostKey();
    expect(key.publicKey).toMatch(/^[A-Za-z0-9_-]{87}$/);
    expect(key.privateKey.extractable).toBe(false);
    await expect(crypto.subtle.exportKey("jwk", key.privateKey)).rejects.toThrow();
  });
});
