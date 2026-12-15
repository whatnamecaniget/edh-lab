# Pod table spike (T-140)

Question: can the group connect browser to browser, with no server of ours and no accounts?

Page: `/edh-lab/lab/table/` (not linked from anywhere). Press "Create a table", send the invite link, friends press "Join
table". Up to 4 players share a counter and a chat.

## How it works

- `lib/table/net/transport.ts`: the `Transport` interface (join, leave, send, onMessage, onPeer). `trystero.ts` is the
  only file that imports the library and is loaded with a dynamic import; `memory.ts` is the unit-test fake; the e2e test
  has its own BroadcastChannel fake.
- The room id (128 bits) and secret (256 bits) are random and live in the URL fragment, which is not sent to any server.
  The secret encrypts the WebRTC offers and answers that cross the relays. The data itself goes over WebRTC (encrypted).
- The host owns the state. Guests send intents; everything received is parsed against `protocol.ts` and size-capped.

## Why Trystero

- MIT, repository `github.com/dmotz/trystero`, single npm maintainer (`dmotz`). Pinned to `0.27.0` (checked with
  `npm view` and the installed LICENSE). It brings `@trystero-p2p/nostr`, `@trystero-p2p/core` and `@noble/secp256k1`.
- Signalling goes over public Nostr relays (5 of its built-in list, chosen from the app id). No account, no key, no server.
- The chunk is about 160 kB (59 kB gzip). Pages other than the table never run it. The service worker precaches every
  built file, so it is still downloaded in the background; excluding it means changing `service-worker.ts`.

Two settings differ from the defaults and matter:

- `identity: "none"`: the default stores a key in IndexedDB, which would let peers recognise a returning player.
- `clearUserIdentity` before every join: Trystero otherwise keeps one peer id per page, and leaving then rejoining took
  16 to 90+ seconds over the real relays. With a new id it took about 1 second.

## What PeerJS would change

PeerJS (MIT) uses a broker server: the free public PeerJS cloud, or one we host. The broker assigns peer ids and relays
the handshake.

- One service to depend on instead of several independent relays; if it is down, nobody connects.
- The broker reads the handshake (there is no room secret), so we would add our own authentication of joiners.
- Star topology (guests connect only to the host) is natural, so guests would not see each other's IP address. Trystero
  connects everyone to everyone.
- Smaller library. It does not solve the missing TURN relay either.

Only the adapter file would change.

## TURN relay (T-155, owner's choice 2026-12-09)

Metered's free plan: 500 MB a month, no card. Cloudflare's TURN was not chosen because it needs a server of ours to
mint short-lived logins.

Setup, once, by the host:

1. In the Metered dashboard open "TURN Server & SFU", then "Credentials".
2. Press "Create Credential", open it and press "Copy configuration snippet". The snippet is the whole
   `new RTCPeerConnection({ iceServers: [...] })` code; paste all of it (the server array on its own works too).
   There is no "ICE" button in the current dashboard.
3. On `/edh-lab/lab/table/` open "Add your relay", paste, press "Save relay", then "Check relay". The connection test
   from this spike now lives at `/edh-lab/lab/table/check/`.

How it is handled:

- The login is never in the repo, the build or a GitHub secret. It is saved in the host's browser (localStorage) and
  can be removed there.
- The invite link carries it in the URL fragment (`&t=`, base64url, not encrypted), so guests set nothing up. Anyone
  holding a link can use the relay's quota, and keeps being able to until the credential is deleted in the dashboard.
  Removing it from the browser does not revoke old links.
- Because it is part of the address, the login also stays in the browser history of the host and of every guest (and in
  synced history, if they use it).
- A guest uses the link's relay and does not save it. A guest's own saved relay is used only when the link has none,
  and never goes into a link they share.
- Pasted text is read by a small data-only parser (`literal.ts`), never evaluated. Only `turn:` and `turns:` addresses
  with a username and credential are kept: at most 8 addresses and 2 logins.
- Trystero gets it as `turnConfig`, which is added to its default STUN servers.

## What others can see

- With a relay, table traffic may pass through the relay provider (still encrypted by WebRTC), and the provider sees the
  IP addresses of those who use it.
- Players in a room see each other's IP address.
- The public relays see each player's IP address, the web address of the site the page came from, timing, and hashed
  topic names. The app id is the neutral `pod-table-v1`; no names or card data are sent.
- Google and Cloudflare STUN servers (Trystero's defaults) see IP addresses.

## Smoke test, 2026-12-08, one Windows machine, Chrome, real relays

- First join: 0.8 to 1.9 s; guests 2 to 4: 0.85 s each. Counter and chat round trip: about 0.1 s.
- Leave and rejoin, host reload: about 0.9 s. One run out of 27 rejoins took 69 s.
- Relay frames contained neither the room id, the secret nor chat text.

This does **not** test the hard part: all peers were on one machine, so no NAT or firewall was crossed.

## Limits

- Without a TURN relay (above) some mobile (carrier NAT) and strict office networks will not connect.
- After 30 s the page says it could not connect, with "Try again". It keeps listening, so a late connection still works.
- A guest trusts the first peer that sends table state as the host. Anyone holding the invite link could pose as host.
  T-143 (seat tokens) should close this before hidden hands travel over it.
- Guests also connect to each other and ignore each other's messages. Private data must be sent with a target peer.
- Counter and chat are not saved; a host reload starts them again.

## Owner test (decides whether to continue)

Add the relay first (above). Two homes plus one phone on mobile data (Wi-Fi off). Host creates the table, sends the
link, everyone presses Join.
Note for each device: did it connect, how long, and what message appeared if not.
