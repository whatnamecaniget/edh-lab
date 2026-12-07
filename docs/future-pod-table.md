# Future: shared pod table (not scheduled)

Owner idea (2026-12-07): invite friends by link and playtest decks together in the browser.

Decisions so far

- No server: peer-to-peer over WebRTC, host authoritative; a small public signalling service for the handshake. Add a tiny relay only if peer connections prove unreliable.
- Assisted play, not enforced rules: automatic mana, tapping, cost payment, combat damage, commander tax and commander damage, and the common targeting patterns (parsed from type line and oracle text, plus hexproof/shroud/protection keywords). Anything unparsed gets a "resolve manually" button; every warning can be overridden. Triggers, the stack and replacement effects stay manual; scripted behaviour is added for the most played cards over time.
- Scryfall data has no machine-readable behaviour, so full rules enforcement is out of scope. Forge needs a Java server, which breaks the static, free setup.

Order

1. Spike: two browsers share one table over a link (manual rules). Proves peer connections work for the group.
2. Table: zones, hidden hands and libraries, life, counters, undo, reconnect, phone layout, lobby and invite link.
3. Assist layer: mana, tapping, costs, combat, commander rules; tests cite Comprehensive Rules numbers.
4. Targeting parser, tested on the most played cards first.
5. Scripted behaviour for top cards.

Check first: can /pod and /lab/replay board models be reused? Do T-133 (data load performance) before starting, since the table loads the same card data on phones.
