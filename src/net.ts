import type { PublicState, Role, ServerMessage } from './protocol'

type Handlers = {
  onOpen: () => void
  onWelcome: (code: string, token: string, role: Role) => void
  onState: (state: PublicState) => void
  onError: (message: string) => void
  onClosed: () => void
}

export function socketUrl() {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws'
  return `${proto}://${location.host}/ws`
}

export function connect(handlers: Handlers) {
  let socket: WebSocket | null = null
  let closed = false
  let queue: unknown[] = []

  function open() {
    socket = new WebSocket(socketUrl())
    socket.addEventListener('open', () => {
      for (const msg of queue) socket?.send(JSON.stringify(msg))
      queue = []
      handlers.onOpen()
    })
    socket.addEventListener('message', (event) => {
      const msg = JSON.parse(String(event.data)) as ServerMessage
      if (msg.type === 'welcome') handlers.onWelcome(msg.code, msg.token, msg.role)
      else if (msg.type === 'state') handlers.onState(msg.state)
      else if (msg.type === 'error') handlers.onError(msg.message)
      else if (msg.type === 'closed') handlers.onClosed()
    })
    socket.addEventListener('close', () => {
      if (!closed) setTimeout(open, 600)
    })
  }

  open()

  return {
    send(msg: unknown) {
      if (socket && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(msg))
      else queue.push(msg)
    },
    close() {
      closed = true
      socket?.close()
    },
  }
}

function sessionKey(code: string, role: Role) {
  return role === 'host' ? `adda:host:${code}` : `adda:play:${code}`
}

export function saveSession(code: string, token: string, role: Role) {
  localStorage.setItem(sessionKey(code, role), JSON.stringify({ token, role }))
}

export function loadSession(code: string, role: Role): { token: string; role: Role } | null {
  const raw = localStorage.getItem(sessionKey(code, role))
  if (!raw) return null
  try {
    return JSON.parse(raw) as { token: string; role: Role }
  } catch {
    return null
  }
}

export function clearSession(code: string, role: Role) {
  localStorage.removeItem(sessionKey(code, role))
}
