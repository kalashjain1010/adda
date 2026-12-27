export type Role = 'host' | 'player' | 'spectator'

export type Phase =
  | 'lobby'
  | 'write'
  | 'vote'
  | 'reveal'
  | 'score'
  | 'ended'

export type ClientMessage =
  | { type: 'host'; token?: string }
  | { type: 'join'; code: string; name: string; token?: string }
  | { type: 'resume'; code: string; token: string }
  | { type: 'start'; rounds: 3 | 5 }
  | { type: 'submit'; text: string }
  | { type: 'vote'; answerId: string }
  | { type: 'next' }
  | { type: 'again' }
  | { type: 'close' }

export type PublicPlayer = {
  id: string
  name: string
  score: number
  connected: boolean
  locked: boolean
  voted: boolean
  spectator: boolean
}

export type PublicAnswer = {
  id: string
  text: string
  author?: string
  voters?: string[]
  points?: number
}

export type PublicState = {
  code: string
  phase: Phase
  paused: boolean
  game: 'punchline' | null
  round: number
  rounds: number
  prompt: string | null
  endsAt: number | null
  players: PublicPlayer[]
  answers: PublicAnswer[]
  you: {
    id: string | null
    role: Role
    name: string | null
    answer: string | null
    answerId: string | null
    votedFor: string | null
    spectator: boolean
  }
  winnerIds: string[]
}

export type ServerMessage =
  | { type: 'welcome'; code: string; token: string; role: Role }
  | { type: 'state'; state: PublicState }
  | { type: 'error'; message: string }
  | { type: 'closed' }
