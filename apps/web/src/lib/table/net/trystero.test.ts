import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTrysteroTransport } from "./trystero";

const calls: string[] = [];
let config: Record<string, unknown> = {};
let receive: (wire: unknown, context: { peerId: string }) => void = () => {};

vi.mock("trystero", () => ({
  clearUserIdentity: async () => {
    calls.push("new identity");
  },
  joinRoom: (given: Record<string, unknown>, roomId: string) => {
    config = given;
    calls.push(`join ${roomId}`);
    return {
      onError: () => {},
      onPeerJoin: () => {},
      onPeerLeave: () => {},
      leave: async () => {
        calls.push("leave");
      },
      getSelf: async () => ({ peerId: `me-${roomId}` }),
      makeAction: () => ({
        send: async () => {},
        onMessage: (handler: typeof receive) => {
          receive = handler;
        },
      }),
    };
  },
}));

const room = { roomId: "room", secret: "hush" };

beforeEach(() => {
  calls.length = 0;
  vi.stubGlobal(
    "RTCPeerConnection",
    class {
      close() {}
    },
  );
});

describe("WebRTC adapter", () => {
  it("encrypts signalling with the secret and sends the relays only a neutral app id", async () => {
    await createTrysteroTransport().join(room);
    expect(config).toMatchObject({ appId: "pod-table-v1", password: "hush", identity: "none", maxUsers: 4 });
  });

  it("adds the relay as turnConfig and leaves the default STUN servers alone", async () => {
    const turn = [{ urls: ["turn:relay.example.test:80"], username: "u", credential: "c" }];
    await createTrysteroTransport().join({ ...room, turn });
    expect(config.turnConfig).toEqual(turn);
    expect(config).not.toHaveProperty("rtcConfig");
  });

  it.each([undefined, []])("joins with the same options as before when the relay is %j", async (turn) => {
    await createTrysteroTransport().join({ ...room, turn });
    expect(Object.keys(config).sort()).toEqual([
      "appId",
      "identity",
      "maxReceiveBytes",
      "maxUsers",
      "password",
      "relayConfig",
    ]);
  });

  it("joins without a relay the browser refuses", async () => {
    vi.stubGlobal(
      "RTCPeerConnection",
      class {
        constructor(given?: RTCConfiguration) {
          if (given?.iceServers) throw new SyntaxError("bad ICE server");
        }
        close() {}
      },
    );
    await createTrysteroTransport().join({
      ...room,
      turn: [{ urls: ["turn:x"], username: "u", credential: "c" }],
    });
    expect(config).not.toHaveProperty("turnConfig");
    expect(calls).toContain("join room");
  });

  // Reusing the peer id made rejoining from the same page take a minute or more over the public relays.
  it("takes a new peer identity for every join", async () => {
    const transport = createTrysteroTransport();
    await transport.join(room);
    await transport.leave();
    await transport.join(room);
    expect(calls).toEqual(["new identity", "join room", "leave", "new identity", "join room"]);
  });

  it("knows its own peer id once joined, and forgets it on leave", async () => {
    const transport = createTrysteroTransport();
    expect(transport.selfId).toBe("");
    await transport.join(room);
    await Promise.resolve();
    expect(transport.selfId).toBe("me-room");
    await transport.leave();
    expect(transport.selfId).toBe("");
  });

  it("drops anything that is not JSON text within the size limit", async () => {
    const transport = createTrysteroTransport();
    const got: unknown[] = [];
    transport.onMessage((message) => got.push(message));
    await transport.join(room);
    for (const wire of [{ v: 1 }, "{nope", `"${"x".repeat(40_000)}"`, '{"v":1}'])
      receive(wire, { peerId: "p" });
    expect(got).toEqual([{ v: 1 }]);
  });
});
