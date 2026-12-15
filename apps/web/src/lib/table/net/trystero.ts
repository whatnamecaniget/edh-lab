/**
 * The real transport: Trystero (MIT), WebRTC data channels with public Nostr relays for the handshake.
 * The only file that imports the library; load it with a dynamic import so other routes never download it.
 */
import { clearUserIdentity, joinRoom, type Room } from "trystero";
import {
  MAX_MESSAGE_BYTES,
  MAX_PLAYERS,
  type PeerId,
  type Transport,
  type TransportProblem,
} from "./transport";
import { browserAccepts } from "./turn";

/** Sent to the relays (hashed with the room id). Deliberately says nothing about the app or its owner. */
const APP_ID = "pod-table-v1";

const PROBLEMS: Partial<Record<string, TransportProblem>> = {
  "peer-connect-failed": "peer-connect-failed",
  "relay-failed": "relay-failed",
  "decrypt-failed": "secret-mismatch",
  "room-full": "room-full",
};

/** Knows its own peer id once joined (empty before): the table session needs it to check the host's proof. */
export interface TrysteroTransport extends Transport {
  readonly selfId: string;
}

export function createTrysteroTransport(): TrysteroTransport {
  const messageHandlers = new Set<(message: unknown, from: PeerId) => void>();
  const peerHandlers = new Set<(peer: PeerId, change: "join" | "leave") => void>();
  let room: Room | null = null;
  let sendRaw: ((message: unknown, to?: PeerId) => void) | null = null;
  let leaving: Promise<void> = Promise.resolve();
  let selfId = "";

  const announce = (peer: PeerId, change: "join" | "leave"): void => {
    for (const handler of peerHandlers) handler(peer, change);
  };

  return {
    async join({ roomId, secret, turn, onProblem }) {
      await leaving;
      if (typeof RTCPeerConnection === "undefined") throw new Error("WebRTC is not available");
      // Trystero keeps one peer id per page. Others still hold state for the old one, which made leaving and
      // rejoining (or "Try again") take a minute or more; a new id connects in about a second.
      await clearUserIdentity(APP_ID);
      const joined = joinRoom(
        {
          appId: APP_ID,
          // Encrypts the offers and answers that cross the public relays.
          password: secret,
          // A new key per visit; the default would keep one in IndexedDB and let peers recognise a returning player.
          identity: "none",
          maxUsers: MAX_PLAYERS,
          maxReceiveBytes: MAX_MESSAGE_BYTES,
          // The Nostr relays of the handshake, not the TURN relay.
          relayConfig: { warnOnRelayFailure: false },
          // Added to Trystero's default STUN servers. A list the browser refuses is left out: the library would fail on
          // it later, out of reach.
          ...(turn?.length && browserAccepts(turn) ? { turnConfig: turn } : {}),
        },
        roomId,
      );
      room = joined;
      void joined
        .getSelf()
        .then((me) => {
          if (room === joined) selfId = me.peerId;
        })
        .catch(() => {});
      joined.onError((error) => {
        const problem = PROBLEMS[error.code];
        if (problem) onProblem?.(problem);
      });
      const action = joined.makeAction<string>("table");
      action.onMessage((wire, { peerId }) => {
        const message = decode(wire);
        if (message === undefined) return;
        for (const handler of messageHandlers) handler(message, peerId);
      });
      sendRaw = (message, to) => {
        // A peer can vanish between the check and the send; its leave event handles that.
        void action.send(JSON.stringify(message), to === undefined ? {} : { target: to }).catch(() => {});
      };
      joined.onPeerJoin(({ peerId }) => announce(peerId, "join"));
      joined.onPeerLeave(({ peerId }) => announce(peerId, "leave"));
    },
    get selfId() {
      return selfId;
    },
    leave() {
      const current = room;
      room = null;
      selfId = "";
      sendRaw = null;
      if (current) leaving = current.leave().catch(() => {});
      return leaving;
    },
    send(message, to) {
      sendRaw?.(message, to);
    },
    onMessage(handler) {
      messageHandlers.add(handler);
      return () => messageHandlers.delete(handler);
    },
    onPeer(handler) {
      peerHandlers.add(handler);
      return () => peerHandlers.delete(handler);
    },
  };
}

/** Messages travel as JSON text; anything else, oversized or unparsable is dropped. */
function decode(wire: unknown): unknown {
  if (typeof wire !== "string" || wire.length > MAX_MESSAGE_BYTES) return undefined;
  try {
    return JSON.parse(wire);
  } catch {
    return undefined;
  }
}
