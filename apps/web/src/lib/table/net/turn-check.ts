/** Does the relay really work from this browser? Gathers relay-only ICE candidates, which only a TURN login gives. */
import type { TurnServer } from "./turn";

export const CHECK_TIMEOUT_MS = 10_000;

export type TurnCheck = "works" | "refused" | "no-relay" | "timeout" | "unavailable";

/** The part of RTCPeerConnection the check uses. */
export interface PeerProbe {
  onicecandidate: ((event: { candidate: { candidate: string } | null }) => void) | null;
  onicecandidateerror: ((event: { errorCode: number }) => void) | null;
  createDataChannel(label: string): unknown;
  createOffer(): Promise<RTCSessionDescriptionInit>;
  setLocalDescription(description: RTCSessionDescriptionInit): Promise<void>;
  close(): void;
}

const browserPeer = (config: RTCConfiguration): PeerProbe => new RTCPeerConnection(config) as PeerProbe;

export function checkTurn(
  servers: TurnServer[],
  createPeer: (config: RTCConfiguration) => PeerProbe = browserPeer,
  timeoutMs = CHECK_TIMEOUT_MS,
): Promise<TurnCheck> {
  return new Promise((resolve) => {
    let peer: PeerProbe | null = null;
    let refused = false;
    const timer = setTimeout(() => finish(refused ? "refused" : "timeout"), timeoutMs);
    const finish = (result: TurnCheck): void => {
      clearTimeout(timer);
      peer?.close();
      peer = null;
      resolve(result);
    };
    const gather = async (): Promise<void> => {
      const probe = createPeer({ iceServers: servers, iceTransportPolicy: "relay" });
      peer = probe;
      probe.onicecandidateerror = ({ errorCode }) => {
        // Only final if no other address of the relay answers.
        if (errorCode === 401) refused = true;
      };
      probe.onicecandidate = ({ candidate }) => {
        if (!candidate) finish(refused ? "refused" : "no-relay");
        else if (/ typ relay\b/.test(candidate.candidate)) finish("works");
      };
      probe.createDataChannel("check");
      await probe.setLocalDescription(await probe.createOffer());
    };
    gather().catch(() => finish("unavailable"));
  });
}
