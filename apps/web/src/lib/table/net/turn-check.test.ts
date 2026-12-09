import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TurnServer } from "./turn";
import { checkTurn, type PeerProbe } from "./turn-check";

const SERVERS: TurnServer[] = [{ urls: ["turn:relay.example.test:80"], username: "u", credential: "c" }];

function fake(gather: (probe: PeerProbe) => void = () => {}) {
  const seen = { config: null as RTCConfiguration | null, closed: 0 };
  const create = (config: RTCConfiguration): PeerProbe => {
    seen.config = config;
    const probe: PeerProbe = {
      onicecandidate: null,
      onicecandidateerror: null,
      createDataChannel: () => ({}),
      createOffer: async () => ({ type: "offer", sdp: "" }),
      setLocalDescription: async () => gather(probe),
      close: () => {
        seen.closed++;
      },
    };
    return probe;
  };
  return { seen, create };
}
const candidate = (type: string) => ({
  candidate: { candidate: `candidate:1 1 udp 1 192.0.2.1 5000 typ ${type}` },
});

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("relay check", () => {
  it("asks for relay candidates only and succeeds on the first one", async () => {
    const { seen, create } = fake((p) => p.onicecandidate?.(candidate("relay")));
    expect(await checkTurn(SERVERS, create)).toBe("works");
    expect(seen.config).toEqual({ iceServers: SERVERS, iceTransportPolicy: "relay" });
    expect(seen.closed).toBe(1);
  });

  it("fails when gathering ends without a relay candidate", async () => {
    const { create } = fake((p) => {
      p.onicecandidate?.(candidate("srflx"));
      p.onicecandidate?.({ candidate: null });
    });
    expect(await checkTurn(SERVERS, create)).toBe("no-relay");
  });

  it("says when the relay refused the login", async () => {
    const { create } = fake((p) => {
      p.onicecandidateerror?.({ errorCode: 401 });
      p.onicecandidate?.({ candidate: null });
    });
    expect(await checkTurn(SERVERS, create)).toBe("refused");
  });

  it.each([403, 486, 508])("says the relay turned the login away on error %i", async (errorCode) => {
    const { create } = fake((p) => {
      p.onicecandidateerror?.({ errorCode });
      p.onicecandidate?.({ candidate: null });
    });
    expect(await checkTurn(SERVERS, create)).toBe("turned-away");
  });

  it("gives up after the timeout", async () => {
    const { seen, create } = fake();
    const result = checkTurn(SERVERS, create, 10_000);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await result).toBe("timeout");
    expect(seen.closed).toBe(1);
  });

  it("reports a browser that cannot run it", async () => {
    const create = () => {
      throw new Error("no WebRTC");
    };
    expect(await checkTurn(SERVERS, create)).toBe("unavailable");
  });
});
