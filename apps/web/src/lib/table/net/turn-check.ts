/** Does the relay really work from this browser? Gathers relay-only ICE candidates, which only a TURN login gives. */
import type { TurnServer } from "./turn";

export const CHECK_TIMEOUT_MS = 10_000;

export type TurnCheck = "works" | "refused" | "turned-away" | "no-relay" | "timeout" | "unavailable";

/** TURN error codes: 401 is a wrong login; these turn a login away (forbidden, over its quota, out of capacity). */
const TURNED_AWAY = [403, 486, 508];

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
    // Only final if no other address of the relay answers.
    let denial: "refused" | "turned-away" | null = null;
    const timer = setTimeout(() => finish(denial ?? "timeout"), timeoutMs);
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
        if (TURNED_AWAY.includes(errorCode)) denial = "turned-away";
        else if (errorCode === 401) denial ??= "refused";
      };
      probe.onicecandidate = ({ candidate }) => {
        if (!candidate) finish(denial ?? "no-relay");
        else if (/ typ relay\b/.test(candidate.candidate)) finish("works");
      };
      probe.createDataChannel("check");
      await probe.setLocalDescription(await probe.createOffer());
    };
    gather().catch(() => finish("unavailable"));
  });
}
