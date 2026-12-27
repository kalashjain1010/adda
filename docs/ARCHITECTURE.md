# Adda: architecture

## Constraint

Cost must stay at zero. No paid realtime vendor, no credit card, no always-on paid VM. The app must run on one laptop on a LAN, and later as one Node process on any free host that can hold a WebSocket.

## Decision: one authoritative Node process

**Chose:** Vite React client + Node HTTP/WebSocket server. In production the Node process serves the built client and the socket on the same origin.

**Rejected:**

| Option | Why it lost |
|---|---|
| Vercel serverless only | Cannot hold a WebSocket. Party state would have to live in a third-party realtime service. |
| Firebase / Supabase Realtime | Fine products. Free tiers pause or cap connections, and the interesting logic would hide inside vendor rules. Interviewers could not read the room loop. |
| Peer-to-peer WebRTC | Host laptop would become the server. Phone-to-phone NAT fails often. Harder to make authoritative. |
| Socket.IO | Extra protocol on top of WebSocket. Rooms, acks, and fallbacks are useful at large scale. This app has 8 players. Raw `ws` keeps the wire format readable. |

## Decision: server owns the truth

Phones send intents: `join`, `submit`, `vote`. The server validates, mutates room state, and broadcasts a **view** per socket.

- Host view: public room, locked-in flags, revealed answers. Never unrevealed text.
- Player view: public room, plus that player's own answer and whether they have voted.
- Spectator view: public room only.

This is the same split used in production multiplayer: clients are untrusted.

## Decision: SQLite snapshots, not Redis

Rooms live in memory for speed. After every mutation the server writes a JSON snapshot to SQLite (`node:sqlite`, no extra dependency). On boot it reloads rooms that are younger than 30 minutes.

**Why not memory only:** a crash or a deploy would wipe a live party. Matah-style clones that survive restart feel finished.

**Why not Postgres:** one Node process, tiny rows, zero ops. Postgres would add a network hop and a hosted account for no gain at this size.

**Tradeoff:** two Node processes would split the room map. v1 is a single process. Horizontal scale would need a room-to-process map. That is a later problem, and the README says so.

## Decision: resume tokens

On create/join the server returns a random token. The browser stores it under `adda:{code}`. Reconnect sends the token. The server rebinds the socket to the same seat.

Tokens are not passwords for a public account. They only reclaim a seat in a short-lived room. They still never go in the URL.

## Wire format

JSON text frames.

Client to server:

```json
{ "type": "host" }
{ "type": "join", "code": "KITE", "name": "Riya", "token": "optional" }
{ "type": "resume", "code": "KITE", "token": "..." }
{ "type": "start", "rounds": 3 }
{ "type": "submit", "text": "..." }
{ "type": "vote", "answerId": "..." }
{ "type": "again" }
{ "type": "close" }
```

Server to client:

```json
{ "type": "welcome", "code": "KITE", "token": "...", "role": "host" }
{ "type": "state", "state": { } }
{ "type": "error", "message": "Room is full" }
```

## Failure modes

| Failure | Behaviour |
|---|---|
| Bad code | Error `No room with that code`. Socket stays open. |
| Duplicate name | Error `That name is taken`. |
| Self-vote | Rejected. Client already hides the button. |
| Host crash | Players see pause. Host resume continues the same timers from remaining time, not a full reset. |
| Process restart | Snapshots restore rooms. Sockets reconnect with tokens. Timers restart from remaining milliseconds stored in the snapshot. |
| Clock skew | Clients never decide timeouts. They render `endsAt` from the server. |

## What a 4-year engineer should be able to talk about

- Why views are filtered per socket
- Why the timer lives on the server
- What happens if two votes arrive in the same tick
- Why SQLite snapshots beat memory-only rooms
- What would break if this ran on two processes
