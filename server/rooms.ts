import { cleanAnswer, cleanName, makeCode, normalizeCode, shuffle, token } from './codes.ts'
import type { SnapshotStore } from './db.ts'
import { PROMPTS } from './games/prompts.ts'
import type { Phase, PublicAnswer, PublicState, Role } from './protocol.ts'

const IDLE_MS = 30 * 60 * 1000
const WRITE_MS = 60_000
const VOTE_MS = 30_000
const MAX_PLAYERS = 8

export type Seat = {
  id: string
  name: string
  token: string
  score: number
  connected: boolean
  spectator: boolean
  answer: string | null
  votedFor: string | null
}

export type Answer = {
  id: string
  playerId: string
  text: string
}

export type Room = {
  code: string
  hostToken: string
  hostConnected: boolean
  paused: boolean
  phase: Phase
  game: 'punchline' | null
  round: number
  rounds: number
  prompt: string | null
  endsAt: number | null
  remainingMs: number | null
  usedPrompts: string[]
  shuffleSeed: string
  seats: Seat[]
  answers: Answer[]
  revealIndex: number
  updatedAt: number
}

export type Engine = {
  rooms: Map<string, Room>
  createHost(): { room: Room; token: string }
  resumeHost(code: string, hostToken: string): Room | { error: string }
  join(code: string, name: string, resumeToken?: string): { room: Room; seat: Seat } | { error: string }
  resume(code: string, resumeToken: string): { room: Room; role: Role; seat: Seat | null } | { error: string }
  disconnect(code: string, token: string): void
  start(code: string, hostToken: string, rounds: 3 | 5): string | null
  submit(code: string, playerToken: string, text: string): string | null
  vote(code: string, playerToken: string, answerId: string): string | null
  next(code: string, hostToken: string): string | null
  again(code: string, hostToken: string): string | null
  close(code: string, hostToken: string): string | null
  tick(now?: number): void
  view(room: Room, role: Role, seat: Seat | null): PublicState
  persist(room: Room): void
  restore(): void
  sweep(now?: number): void
}

export function createEngine(store: SnapshotStore, nowFn = () => Date.now()): Engine {
  const rooms = new Map<string, Room>()

  function persist(room: Room) {
    room.updatedAt = nowFn()
    store.save(room.code, JSON.stringify(room), room.updatedAt)
  }

  function drop(code: string) {
    rooms.delete(code)
    store.remove(code)
  }

  function pickPrompt(room: Room): string {
    const left = PROMPTS.filter((p) => !room.usedPrompts.includes(p))
    const pool = left.length ? left : PROMPTS
    const prompt = pool[Math.floor(Math.random() * pool.length)]
    room.usedPrompts.push(prompt)
    return prompt
  }

  function seated(room: Room) {
    return room.seats.filter((s) => !s.spectator)
  }

  function connectedSeated(room: Room) {
    return seated(room).filter((s) => s.connected)
  }

  function beginWrite(room: Room) {
    room.phase = 'write'
    room.prompt = pickPrompt(room)
    room.answers = []
    room.revealIndex = 0
    room.shuffleSeed = token()
    room.endsAt = nowFn() + WRITE_MS
    room.remainingMs = null
    for (const seat of room.seats) {
      seat.answer = null
      seat.votedFor = null
    }
  }

  function collectAnswers(room: Room) {
    room.answers = seated(room)
      .filter((s) => s.answer)
      .map((s) => ({ id: token().slice(0, 8), playerId: s.id, text: s.answer as string }))
  }

  function beginVote(room: Room) {
    collectAnswers(room)
    if (room.answers.length < 2) {
      room.phase = 'score'
      room.endsAt = null
      return
    }
    room.phase = 'vote'
    room.endsAt = nowFn() + VOTE_MS
    room.remainingMs = null
  }

  function beginReveal(room: Room) {
    room.phase = 'reveal'
    room.revealIndex = 0
    room.endsAt = null
    applyScores(room)
  }

  function eligibleVoters(room: Room, answer: Answer) {
    return seated(room).filter((s) => s.id !== answer.playerId)
  }

  function votesFor(room: Room, answerId: string) {
    return seated(room).filter((s) => s.votedFor === answerId)
  }

  function applyScores(room: Room) {
    for (const answer of room.answers) {
      const voters = votesFor(room, answer.id)
      const author = room.seats.find((s) => s.id === answer.playerId)
      if (!author) continue
      let points = voters.length * 100
      const eligible = eligibleVoters(room, answer).length
      if (eligible > 0 && voters.length === eligible) points += 100
      author.score += points
    }
  }

  function maybeAdvanceWrite(room: Room) {
    const players = connectedSeated(room)
    if (players.length && players.every((s) => s.answer)) beginVote(room)
  }

  function maybeAdvanceVote(room: Room) {
    const voters = connectedSeated(room).filter((s) => {
      const own = room.answers.find((a) => a.playerId === s.id)
      return !own || room.answers.length > 1
    })
    if (voters.length && voters.every((s) => s.votedFor)) beginReveal(room)
  }

  function pause(room: Room) {
    if (room.paused) return
    room.paused = true
    if (room.endsAt) room.remainingMs = Math.max(0, room.endsAt - nowFn())
    room.endsAt = null
  }

  function unpause(room: Room) {
    if (!room.paused) return
    room.paused = false
    if (room.remainingMs != null) {
      room.endsAt = nowFn() + room.remainingMs
      room.remainingMs = null
    }
  }

  const engine: Engine = {
    rooms,
    createHost() {
      const code = makeCode(new Set(rooms.keys()))
      const room: Room = {
        code,
        hostToken: token(),
        hostConnected: true,
        paused: false,
        phase: 'lobby',
        game: null,
        round: 0,
        rounds: 3,
        prompt: null,
        endsAt: null,
        remainingMs: null,
        usedPrompts: [],
        shuffleSeed: token(),
        seats: [],
        answers: [],
        revealIndex: 0,
        updatedAt: nowFn(),
      }
      rooms.set(code, room)
      persist(room)
      return { room, token: room.hostToken }
    },
    resumeHost(code, hostToken) {
      const room = rooms.get(normalizeCode(code))
      if (!room) return { error: 'No room with that code' }
      if (room.hostToken !== hostToken) return { error: 'No room with that code' }
      room.hostConnected = true
      unpause(room)
      persist(room)
      return room
    },
    join(code, name, resumeToken) {
      const room = rooms.get(normalizeCode(code))
      if (!room) return { error: 'No room with that code' }
      if (resumeToken) {
        const existing = room.seats.find((s) => s.token === resumeToken)
        if (existing) {
          existing.connected = true
          persist(room)
          return { room, seat: existing }
        }
      }
      const cleaned = cleanName(name)
      if (!cleaned) return { error: 'Enter a name with 1 to 16 letters or numbers' }
      if (room.seats.some((s) => s.name.toLowerCase() === cleaned.toLowerCase())) {
        return { error: 'That name is taken' }
      }
      const playing = room.phase !== 'lobby' && room.phase !== 'ended'
      const full = seated(room).length >= MAX_PLAYERS
      if (full && !playing) return { error: 'Room is full' }
      const seat: Seat = {
        id: token().slice(0, 8),
        name: cleaned,
        token: token(),
        score: 0,
        connected: true,
        spectator: playing || full,
        answer: null,
        votedFor: null,
      }
      room.seats.push(seat)
      persist(room)
      return { room, seat }
    },
    resume(code, resumeToken) {
      const room = rooms.get(normalizeCode(code))
      if (!room) return { error: 'No room with that code' }
      if (room.hostToken === resumeToken) {
        room.hostConnected = true
        unpause(room)
        persist(room)
        return { room, role: 'host', seat: null }
      }
      const seat = room.seats.find((s) => s.token === resumeToken)
      if (!seat) return { error: 'No room with that code' }
      seat.connected = true
      persist(room)
      return { room, role: seat.spectator ? 'spectator' : 'player', seat }
    },
    disconnect(code, tok) {
      const room = rooms.get(code)
      if (!room) return
      if (room.hostToken === tok) {
        room.hostConnected = false
        pause(room)
        persist(room)
        return
      }
      const seat = room.seats.find((s) => s.token === tok)
      if (seat) {
        seat.connected = false
        persist(room)
      }
    },
    start(code, hostToken, rounds) {
      const room = rooms.get(code)
      if (!room || room.hostToken !== hostToken) return 'No room with that code'
      if (room.phase !== 'lobby' && room.phase !== 'ended') return 'Match already started'
      if (connectedSeated(room).length < 3) return 'Need at least 3 players to start'
      room.game = 'punchline'
      room.rounds = rounds === 5 ? 5 : 3
      room.round = 1
      for (const seat of room.seats) {
        seat.score = 0
        seat.spectator = false
      }
      if (seated(room).length > MAX_PLAYERS) {
        room.seats.filter((s) => !s.spectator).slice(MAX_PLAYERS).forEach((s) => {
          s.spectator = true
        })
      }
      beginWrite(room)
      persist(room)
      return null
    },
    submit(code, playerToken, text) {
      const room = rooms.get(code)
      if (!room) return 'No room with that code'
      if (room.paused) return 'Host disconnected'
      if (room.phase !== 'write') return 'Not writing now'
      const seat = room.seats.find((s) => s.token === playerToken)
      if (!seat || seat.spectator) return 'You are watching this match'
      if (seat.answer) return 'Answer locked'
      const cleaned = cleanAnswer(text)
      if (!cleaned) return 'Write an answer first'
      seat.answer = cleaned
      maybeAdvanceWrite(room)
      persist(room)
      return null
    },
    vote(code, playerToken, answerId) {
      const room = rooms.get(code)
      if (!room) return 'No room with that code'
      if (room.paused) return 'Host disconnected'
      if (room.phase !== 'vote') return 'Not voting now'
      const seat = room.seats.find((s) => s.token === playerToken)
      if (!seat || seat.spectator) return 'You are watching this match'
      if (seat.votedFor) return 'Vote locked'
      const answer = room.answers.find((a) => a.id === answerId)
      if (!answer) return 'Pick an answer'
      if (answer.playerId === seat.id) return 'Pick the best answer. Not yours.'
      seat.votedFor = answerId
      maybeAdvanceVote(room)
      persist(room)
      return null
    },
    next(code, hostToken) {
      const room = rooms.get(code)
      if (!room || room.hostToken !== hostToken) return 'No room with that code'
      if (room.phase === 'reveal') {
        if (room.revealIndex < room.answers.length - 1) room.revealIndex += 1
        else room.phase = 'score'
        persist(room)
        return null
      }
      if (room.phase === 'score') {
        if (room.round >= room.rounds) {
          room.phase = 'ended'
          room.prompt = null
        } else {
          room.round += 1
          beginWrite(room)
        }
        persist(room)
        return null
      }
      return 'Nothing to advance'
    },
    again(code, hostToken) {
      const room = rooms.get(code)
      if (!room || room.hostToken !== hostToken) return 'No room with that code'
      room.phase = 'lobby'
      room.game = null
      room.round = 0
      room.prompt = null
      room.endsAt = null
      room.answers = []
      room.usedPrompts = []
      for (const seat of room.seats) {
        seat.score = 0
        seat.answer = null
        seat.votedFor = null
        seat.spectator = false
      }
      persist(room)
      return null
    },
    close(code, hostToken) {
      const room = rooms.get(code)
      if (!room || room.hostToken !== hostToken) return 'No room with that code'
      drop(code)
      return null
    },
    tick(now = nowFn()) {
      for (const room of rooms.values()) {
        if (room.paused || !room.endsAt || now < room.endsAt) continue
        if (room.phase === 'write') beginVote(room)
        else if (room.phase === 'vote') beginReveal(room)
        persist(room)
      }
    },
    view(room, role, seat) {
      const revealed = room.phase === 'reveal' || room.phase === 'score' || room.phase === 'ended'
      const voting = room.phase === 'vote' || revealed
      let answers: PublicAnswer[] = []
      if (voting) {
        const ordered = shuffle(room.answers, room.shuffleSeed)
        const visible = room.phase === 'reveal' ? ordered.slice(0, room.revealIndex + 1) : ordered
        answers = visible.map((answer) => {
          const item: PublicAnswer = { id: answer.id, text: answer.text }
          if (revealed) {
            const author = room.seats.find((s) => s.id === answer.playerId)
            const voters = votesFor(room, answer.id)
            item.author = author?.name
            item.voters = voters.map((v) => v.name)
            let points = voters.length * 100
            const eligible = eligibleVoters(room, answer).length
            if (eligible > 0 && voters.length === eligible) points += 100
            item.points = points
          }
          return item
        })
      }
      const top = Math.max(0, ...seated(room).map((s) => s.score))
      return {
        code: room.code,
        phase: room.phase,
        paused: room.paused,
        game: room.game,
        round: room.round,
        rounds: room.rounds,
        prompt: room.prompt,
        endsAt: room.endsAt,
        players: room.seats.map((s) => ({
          id: s.id,
          name: s.name,
          score: s.score,
          connected: s.connected,
          locked: Boolean(s.answer),
          voted: Boolean(s.votedFor),
          spectator: s.spectator,
        })),
        answers,
        you: {
          id: seat?.id ?? null,
          role,
          name: seat?.name ?? null,
          answer: seat?.answer ?? null,
          answerId: seat ? (room.answers.find((a) => a.playerId === seat.id)?.id ?? null) : null,
          votedFor: seat?.votedFor ?? null,
          spectator: seat?.spectator ?? role === 'spectator',
        },
        winnerIds: room.phase === 'ended' ? seated(room).filter((s) => s.score === top).map((s) => s.id) : [],
      }
    },
    persist,
    restore() {
      for (const raw of store.load()) {
        const room = raw as Room
        if (!room?.code) continue
        room.hostConnected = false
        room.paused = room.phase !== 'lobby' && room.phase !== 'ended'
        for (const seat of room.seats) seat.connected = false
        rooms.set(room.code, room)
      }
    },
    sweep(now = nowFn()) {
      store.sweep(now - IDLE_MS)
      const stale: string[] = []
      for (const room of rooms.values()) {
        const live = room.hostConnected || room.seats.some((s) => s.connected)
        if (!live && now - room.updatedAt > IDLE_MS) stale.push(room.code)
      }
      for (const code of stale) drop(code)
    },
  }

  return engine
}
