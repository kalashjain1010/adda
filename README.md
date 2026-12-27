# Adda

The TV is the game. Phones are the controllers.

Host a room on a laptop or TV. Friends join from their phones with a 4-letter code. First game: **Punchline**, a write-and-vote party game with original prompts.

No accounts. No paid APIs. One Node process.

## Run locally

Needs Node 22.13+ (`node:sqlite` and TypeScript strip).

```bash
npm install
npm run dev
```

- Client: http://localhost:5173
- Server: http://localhost:8787

Open `/host` on the shared screen. Open `/play` on other browsers or phones on the same machine. For phones on the LAN, use the laptop IP and port 5173; Vite proxies `/ws` to the server.

```bash
npm test
npm run build
npm start
```

`npm start` serves the built client and the socket on port 8787.

## Stack

- React 19, TypeScript, Vite
- Node `http` + `ws`
- SQLite snapshots via `node:sqlite`
- Server-authoritative rooms, filtered views, resume tokens

## Docs

- [Product spec](docs/PRODUCT.md)
- [Architecture](docs/ARCHITECTURE.md)

## Limits

One Node process. Two processes would split the in-memory room map. Fine for a party. Not a multi-region game server.
