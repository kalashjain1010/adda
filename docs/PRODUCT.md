# Adda: product spec

Living-room party games. One shared screen runs the room. Phones are the controllers.

This document is the source of truth for behaviour. Where the code and this file disagree, the code wins and this file gets fixed.

## Who it is for

A group of 3 to 8 people in one room. One person puts a laptop or TV on `/host`. Everyone else opens `/play` on a phone, types a 4-letter code, and plays. No account. No app install. No paid service.

## Why this exists

Kalash already has *Nation Wants to Guess*, a single-screen quiz. That game is one device passed around. Adda is a different product: many devices, one authoritative server, reconnects, hidden information, and a host that cannot see private answers.

Interviewers can open two browsers and play it. That is the point.

## Surfaces

| Route | Who | Job |
|---|---|---|
| `/` | anyone | Host a room, or join with a code |
| `/host` | the shared screen | Create a room, show the code, pick a game, drive pace |
| `/host/:code` | the shared screen | Live room |
| `/play` | a phone | Enter code and name |
| `/play/:code` | a phone | Lobby, private input, voting |

## Room lifecycle

1. Host opens `/host`. Server creates a room and returns a 4-letter code plus a host resume token.
2. Host screen shows the code in large type, the join URL, and a live player list.
3. A phone joins with code + display name. Server assigns a player id and a resume token. Name must be unique in that room, case-insensitive.
4. Host picks **Punchline** and starts when at least 3 players are connected.
5. Game runs. Server owns timers, scores, and whose turn it is to act.
6. After the last round, host can play again (scores reset) or close the room.

### Room rules

- Codes use `ABCDEFGHJKLMNPQRSTUVWXYZ` (no I, O). Four letters. Collision retries.
- Max 8 seated players. A 9th join is rejected with `Room is full`.
- Display name: 1 to 16 characters after trim. Letters, numbers, spaces. No empty names.
- A phone refresh must reclaim the same seat if the resume token is present.
- A dropped phone stays in the list as disconnected for the rest of the match. It can return.
- If the host screen drops, the room pauses. Players see `Host disconnected`. Host resume unpauses.
- Rooms with no connected sockets for 30 minutes are deleted.
- The host cannot read a player's unsubmitted answer or who voted for whom until the reveal.

## Punchline

Write-and-vote. Original prompts. Not a clone of any commercial deck: every prompt in `server/games/prompts.ts` was written for this repo.

### Match

- Default 3 rounds. Host may pick 3 or 5 before start.
- Each round has one prompt, the same for every player.
- Write timer: 60 seconds. Vote timer: 30 seconds.
- A player who misses the write timer sits that round out. They may still vote.
- Need at least 2 submitted answers to open voting. Otherwise the round is skipped and nobody scores.

### Write

- Phone shows the prompt and a text field, max 80 characters.
- Submit locks the answer. No edits after submit.
- TV shows who has locked in, never the text.
- When every connected player has submitted, voting starts early.

### Vote

- TV shows shuffled answers with no names.
- Phone shows the same answers. A player cannot vote for their own answer. The button is hidden, and the server rejects a self-vote.
- Vote is final.
- When every eligible voter has voted, reveal starts early.

### Reveal and score

- TV reveals one answer at a time: text, author, voters.
- Each vote received is 100 points.
- If an answer gets every eligible vote, author gets 100 bonus points.
- Scores persist across rounds. Ties share the rank.

### After the match

- TV shows final ranking.
- Host: `Play again` (same room, same players, scores zero) or `Close room`.

## Copy

Exact strings. Do not paraphrase in the UI.

| Place | Copy |
|---|---|
| Home title | Adda |
| Home line | The TV is the game. Phones are the controllers. |
| Host CTA | Host a room |
| Join CTA | Join with a code |
| Code label | Room code |
| Name label | Your name |
| Waiting | Waiting for players |
| Need players | Need at least 3 players to start |
| Start | Start Punchline |
| Write placeholder | Your answer |
| Lock | Lock answer |
| Locked | Answer locked |
| Vote hint | Pick the best answer. Not yours. |
| Host gone | Host disconnected |
| Full | Room is full |
| Bad code | No room with that code |
| Taken name | That name is taken |
| Play again | Play again |
| Close | Close room |

## Edge cases

- Two phones submit the same answer text. Both stay. Voting treats them as separate cards. Authors stay hidden until reveal.
- Host starts, then a player disconnects during write. Timer still runs. Their empty seat does not block voting if others submitted.
- Last connected player leaves. Room stays until the 30 minute idle sweep, so they can return.
- Player tries to join a match already in progress. They spectate: they see the TV-safe state, they do not write or vote, they play next match if the host hits Play again.
- Invalid JSON or unknown message type: server replies `{ type: "error", message: "Bad message" }` and keeps the socket.
- Oversized answer: server trims to 80 and accepts. Empty answer after trim is rejected.

## Out of scope for v1

Accounts, payments, public matchmaking, native apps, more than one game, profanity ML, and a hosted always-on server. Punchline has to be fun and correct first.

## Success

A stranger can host, three phones can join, one full Punchline match can finish, a phone refresh mid-round returns to the same seat, and the TV never leaks an answer before reveal.
