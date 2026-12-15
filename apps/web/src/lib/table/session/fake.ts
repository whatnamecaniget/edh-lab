/**
 * Fake transport for session tests: peers on one hub, messages queued and delivered by `deliver()`, each one a
 * JSON round trip as on the wire. Counts the bytes each peer sends (per receiver, as a relay carries them), and
 * can deliver every message twice to test idempotency. CI must not depend on public relays.
 */
import type { JoinOptions, PeerId } from "../net/transport";
import type { SessionTransport } from "./host";

type MessageHandler = (message: unknown, from: PeerId) => void;
type PeerHandler = (peer: PeerId, change: "join" | "leave") => void;

export interface FakeTransport extends SessionTransport {
  readonly selfId: PeerId;
}

export interface SentRecord {
  to: PeerId;
  /**
   * The message type (`t`), for counting full views and patches. A message sent in parts counts once, under
   * its own type on its first part; later parts are "part".
   */
  t: string;
  /** UTF-8 bytes, as the relay carries them. */
  bytes: number;
}

function messageType(message: unknown): string {
  if (typeof message !== "object" || message === null) return "?";
  const m = message as { t?: unknown; i?: unknown; data?: unknown };
  if (m.t === "part" && m.i === 0 && typeof m.data === "string")
    return /^\{"v":2,"t":"(\w+)"/.exec(m.data)?.[1] ?? "part";
  return String(m.t);
}

export interface FakeHub {
  transport(): FakeTransport;
  /** Delivers queued messages and peer changes, including any queued while delivering. Returns how many. */
  deliver(): number;
  queued(): number;
  /** What `peer` has sent so far. */
  sent(peer: PeerId): SentRecord[];
  bytesSent(peer: PeerId): number;
  /** Deliver every message twice. */
  duplicate: boolean;
}

type Item =
  | { kind: "message"; to: PeerId; from: PeerId; wire: string }
  | { kind: "peer"; to: PeerId; peer: PeerId; change: "join" | "leave" };

interface Member {
  id: PeerId;
  room: string | null;
  messages: Set<MessageHandler>;
  peers: Set<PeerHandler>;
}

export function createFakeHub(): FakeHub {
  const members = new Map<PeerId, Member>();
  const queue: Item[] = [];
  const log = new Map<PeerId, SentRecord[]>();
  let next = 0;

  const roomOf = (options: JoinOptions): string => `${options.roomId}/${options.secret}`;
  const others = (self: Member): Member[] =>
    [...members.values()].filter((m) => m !== self && m.room !== null && m.room === self.room);

  const hub: FakeHub = {
    duplicate: false,
    transport() {
      const self: Member = { id: `fake-${next++}`, room: null, messages: new Set(), peers: new Set() };
      members.set(self.id, self);
      return {
        selfId: self.id,
        async join(options) {
          self.room = roomOf(options);
          for (const other of others(self)) {
            queue.push({ kind: "peer", to: other.id, peer: self.id, change: "join" });
            queue.push({ kind: "peer", to: self.id, peer: other.id, change: "join" });
          }
        },
        async leave() {
          if (self.room === null) return;
          for (const other of others(self))
            queue.push({ kind: "peer", to: other.id, peer: self.id, change: "leave" });
          self.room = null;
        },
        send(message, to) {
          if (self.room === null) return;
          const wire = JSON.stringify(message);
          const t = messageType(message);
          const bytes = new TextEncoder().encode(wire).length;
          const sent = log.get(self.id) ?? [];
          log.set(self.id, sent);
          for (const other of others(self)) {
            if (to !== undefined && other.id !== to) continue;
            sent.push({ to: other.id, t, bytes });
            queue.push({ kind: "message", to: other.id, from: self.id, wire });
            if (hub.duplicate) queue.push({ kind: "message", to: other.id, from: self.id, wire });
          }
        },
        onMessage(handler) {
          self.messages.add(handler);
          return () => self.messages.delete(handler);
        },
        onPeer(handler) {
          self.peers.add(handler);
          return () => self.peers.delete(handler);
        },
      };
    },
    deliver() {
      let n = 0;
      for (let item = queue.shift(); item; item = queue.shift()) {
        if (++n > 1_000_000) throw new Error("message storm");
        const to = members.get(item.to);
        if (!to || to.room === null) continue;
        if (item.kind === "peer") for (const h of [...to.peers]) h(item.peer, item.change);
        else for (const h of [...to.messages]) h(JSON.parse(item.wire), item.from);
      }
      return n;
    },
    queued: () => queue.length,
    sent: (peer) => (log.get(peer) ?? []).slice(),
    bytesSent: (peer) => (log.get(peer) ?? []).reduce((n, r) => n + r.bytes, 0),
  };
  return hub;
}

/** Delivers until nothing is queued and no session has signing, checking or saving in flight. */
export async function settle(hub: FakeHub, sessions: readonly { idle(): Promise<void> }[]): Promise<void> {
  for (let round = 0; round < 1000; round++) {
    hub.deliver();
    await Promise.all(sessions.map((s) => s.idle()));
    if (hub.queued() === 0) return;
  }
  throw new Error("the sessions did not settle");
}
