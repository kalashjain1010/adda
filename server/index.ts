import { createServer } from 'node:http'
import { readFileSync, existsSync, statSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { WebSocketServer, type WebSocket } from 'ws'
import { openStore } from './db.ts'
import type { ClientMessage, Role, ServerMessage } from './protocol.ts'
import { createEngine, type Room, type Seat } from './rooms.ts'

const PORT = Number(process.env.PORT || 8787)
const DEV = process.env.ADDA_DEV === '1'
const ROOT = fileURLToPath(new URL('..', import.meta.url))
const DIST = join(ROOT, 'dist')
const store = openStore(process.env.VERCEL ? '/tmp/adda.sqlite' : join(ROOT, 'data', 'adda.sqlite'))
const engine = createEngine(store)
engine.restore()

type Client = {
  socket: WebSocket
  code: string | null
  token: string | null
  role: Role | null
}

const clients = new Set<Client>()

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
}

function send(socket: WebSocket, message: ServerMessage) {
  if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(message))
}

function seatFor(room: Room, token: string | null): Seat | null {
  if (!token) return null
  return room.seats.find((s) => s.token === token) ?? null
}

function broadcast(code: string) {
  const room = engine.rooms.get(code)
  if (!room) {
    for (const client of clients) {
      if (client.code === code) send(client.socket, { type: 'closed' })
    }
    return
  }
  for (const client of clients) {
    if (client.code !== code || !client.role) continue
    const seat = client.role === 'host' ? null : seatFor(room, client.token)
    send(client.socket, { type: 'state', state: engine.view(room, client.role, seat) })
  }
}

function fail(client: Client, message: string) {
  send(client.socket, { type: 'error', message })
}

function attach(client: Client, code: string, token: string, role: Role) {
  client.code = code
  client.token = token
  client.role = role
  send(client.socket, { type: 'welcome', code, token, role })
  broadcast(code)
}

function handle(client: Client, raw: string) {
  let msg: ClientMessage
  try {
    msg = JSON.parse(raw) as ClientMessage
  } catch {
    fail(client, 'Bad message')
    return
  }
  if (!msg || typeof msg.type !== 'string') {
    fail(client, 'Bad message')
    return
  }

  if (msg.type === 'host') {
    if (msg.token && client.code) {
      const resumed = engine.resumeHost(client.code, msg.token)
      if ('error' in resumed) return fail(client, resumed.error)
      attach(client, resumed.code, msg.token, 'host')
      return
    }
    const created = engine.createHost()
    attach(client, created.room.code, created.token, 'host')
    return
  }

  if (msg.type === 'resume') {
    const resumed = engine.resume(msg.code, msg.token)
    if ('error' in resumed) return fail(client, resumed.error)
    attach(client, resumed.room.code, msg.token, resumed.role)
    return
  }

  if (msg.type === 'join') {
    const joined = engine.join(msg.code, msg.name, msg.token)
    if ('error' in joined) return fail(client, joined.error)
    attach(client, joined.room.code, joined.seat.token, joined.seat.spectator ? 'spectator' : 'player')
    return
  }

  if (!client.code || !client.token || !client.role) {
    fail(client, 'Join a room first')
    return
  }

  if (msg.type === 'start') {
    if (client.role !== 'host') return fail(client, 'Only the host can start')
    const err = engine.start(client.code, client.token, msg.rounds)
    if (err) return fail(client, err)
    broadcast(client.code)
    return
  }

  if (msg.type === 'submit') {
    const err = engine.submit(client.code, client.token, msg.text)
    if (err) return fail(client, err)
    broadcast(client.code)
    return
  }

  if (msg.type === 'vote') {
    const err = engine.vote(client.code, client.token, msg.answerId)
    if (err) return fail(client, err)
    broadcast(client.code)
    return
  }

  if (msg.type === 'next') {
    if (client.role !== 'host') return fail(client, 'Only the host can continue')
    const err = engine.next(client.code, client.token)
    if (err) return fail(client, err)
    broadcast(client.code)
    return
  }

  if (msg.type === 'again') {
    if (client.role !== 'host') return fail(client, 'Only the host can restart')
    const err = engine.again(client.code, client.token)
    if (err) return fail(client, err)
    broadcast(client.code)
    return
  }

  if (msg.type === 'close') {
    if (client.role !== 'host') return fail(client, 'Only the host can close')
    const code = client.code
    const err = engine.close(code, client.token)
    if (err) return fail(client, err)
    broadcast(code)
    return
  }

  fail(client, 'Bad message')
}

function serveStatic(url: string, res: import('node:http').ServerResponse) {
  if (DEV || !existsSync(DIST)) {
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' })
    res.end('Adda server. In dev, open the Vite URL.')
    return
  }
  const safe = normalize(url.split('?')[0]).replace(/^(\.\.[/\\])+/, '')
  let file = join(DIST, safe === '/' ? 'index.html' : safe)
  if (!file.startsWith(DIST)) {
    res.writeHead(403)
    res.end()
    return
  }
  if (!existsSync(file) || statSync(file).isDirectory()) file = join(DIST, 'index.html')
  const body = readFileSync(file)
  res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream' })
  res.end(body)
}

const server = createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ ok: true, rooms: engine.rooms.size }))
    return
  }
  serveStatic(req.url || '/', res)
})

const wss = new WebSocketServer(process.env.VERCEL ? { server } : { server, path: '/ws' })

wss.on('connection', (socket) => {
  const client: Client = { socket, code: null, token: null, role: null }
  clients.add(client)
  socket.on('message', (data) => handle(client, String(data)))
  socket.on('close', () => {
    clients.delete(client)
    if (client.code && client.token) {
      engine.disconnect(client.code, client.token)
      broadcast(client.code)
    }
  })
})

setInterval(() => {
  const before = new Map(
    [...engine.rooms.values()].map((room) => [room.code, `${room.phase}:${room.paused}:${room.round}`]),
  )
  engine.tick()
  engine.sweep()
  for (const room of engine.rooms.values()) {
    const key = `${room.phase}:${room.paused}:${room.round}`
    if (before.get(room.code) !== key) broadcast(room.code)
  }
  for (const code of before.keys()) {
    if (!engine.rooms.has(code)) broadcast(code)
  }
}, 250)

export default server

if (!process.env.VERCEL) {
  server.listen(PORT, () => {
    console.log(`Adda server on http://localhost:${PORT}`)
  })
}
