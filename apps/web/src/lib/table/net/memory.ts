/** In-memory transport for unit tests: peers on one hub in the same room reach each other synchronously. */
import type { JoinOptions, PeerId, Transport, TransportProblem } from "./transport";

type MessageHandler = (message: unknown, from: PeerId) => void;
type PeerHandler = (peer: PeerId, change: "join" | "leave") => void;

interface Member {
  id: PeerId;
  options: JoinOptions | null;
  messages: Set<MessageHandler>;
  peers: Set<PeerHandler>;
}

export interface MemoryHub {
  transport(): Transport;
  /** Reports a connection problem to everyone who has joined. */
  problem(problem: TransportProblem): void;
}

export function createMemoryHub(): MemoryHub {
  const members = new Set<Member>();
  let nextId = 0;

  const others = (self: Member): Member[] =>
    [...members].filter(
      (m) =>
        m !== self &&
        m.options?.roomId === self.options?.roomId &&
        m.options?.secret === self.options?.secret,
    );

  const announce = (to: Member, peer: Member, change: "join" | "leave"): void => {
    for (const handler of to.peers) handler(peer.id, change);
  };

  return {
    problem(problem) {
      for (const m of members) m.options?.onProblem?.(problem);
    },
    transport() {
      const self: Member = { id: `peer-${nextId++}`, options: null, messages: new Set(), peers: new Set() };
      return {
        async join(options) {
          self.options = options;
          members.add(self);
          for (const other of others(self)) {
            if (!members.has(self)) return;
            announce(other, self, "join");
            announce(self, other, "join");
          }
        },
        async leave() {
          if (!members.has(self)) return;
          const peers = others(self);
          members.delete(self);
          for (const other of peers) announce(other, self, "leave");
        },
        send(message, to) {
          if (!members.has(self)) return;
          const wire = JSON.stringify(message);
          for (const other of others(self)) {
            if (to !== undefined && other.id !== to) continue;
            for (const handler of other.messages) handler(JSON.parse(wire), self.id);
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
  };
}
