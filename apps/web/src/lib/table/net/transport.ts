/** How the pod table talks to other browsers. The WebRTC adapter and the test fake both implement this. */
import type { TurnServer } from "./turn";

export const MAX_PLAYERS = 4;
/** Largest message either side accepts: a full chat history with every character escaped still fits. */
export const MAX_MESSAGE_BYTES = 32 * 1024;

export type PeerId = string;

export interface RoomKey {
  roomId: string;
  secret: string;
}

/** Why a transport thinks a connection is not happening. Hints only: the session still waits for the timeout. */
export type TransportProblem = "peer-connect-failed" | "relay-failed" | "secret-mismatch" | "room-full";

export interface JoinOptions extends RoomKey {
  /** TURN relay for networks that block direct connections. */
  turn?: TurnServer[];
  onProblem?: (problem: TransportProblem) => void;
}

export interface Transport {
  join(options: JoinOptions): Promise<void>;
  leave(): Promise<void>;
  /** Sends to one peer, or to everyone in the room when `to` is omitted. */
  send(message: unknown, to?: PeerId): void;
  /** Messages are whatever the other side sent: parse before use. */
  onMessage(handler: (message: unknown, from: PeerId) => void): () => void;
  onPeer(handler: (peer: PeerId, change: "join" | "leave") => void): () => void;
}
