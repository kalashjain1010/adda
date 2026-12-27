import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { memoryStore } from '../server/db.ts'
import { createEngine } from '../server/rooms.ts'

function setup() {
  let now = 1_000_000
  const engine = createEngine(memoryStore(), () => now)
  return {
    engine,
    advance(ms: number) {
      now += ms
      engine.tick(now)
    },
  }
}

function fill(engine: ReturnType<typeof createEngine>, code: string) {
  const a = engine.join(code, 'Riya')
  const b = engine.join(code, 'Aman')
  const c = engine.join(code, 'Neel')
  assert.ok(!('error' in a) && !('error' in b) && !('error' in c))
  return { a, b, c }
}

describe('rooms', () => {
  it('rejects a start with fewer than 3 players', () => {
    const { engine } = setup()
    const { room, token } = engine.createHost()
    engine.join(room.code, 'Riya')
    engine.join(room.code, 'Aman')
    assert.equal(engine.start(room.code, token, 3), 'Need at least 3 players to start')
  })

  it('hides answers from the host during write', () => {
    const { engine } = setup()
    const { room, token } = engine.createHost()
    const players = fill(engine, room.code)
    assert.equal(engine.start(room.code, token, 3), null)
    const live = engine.rooms.get(room.code)!
    engine.submit(room.code, players.a.seat.token, 'The printer is plotting')
    const hostView = engine.view(live, 'host', null)
    assert.equal(hostView.answers.length, 0)
    assert.equal(hostView.players.find((p) => p.name === 'Riya')?.locked, true)
    const riya = engine.view(live, 'player', live.seats.find((s) => s.name === 'Riya')!)
    assert.equal(riya.you.answer, 'The printer is plotting')
  })

  it('blocks a self vote and scores a unanimous pick', () => {
    const { engine } = setup()
    const { room, token } = engine.createHost()
    const players = fill(engine, room.code)
    engine.start(room.code, token, 3)
    engine.submit(room.code, players.a.seat.token, 'Alpha')
    engine.submit(room.code, players.b.seat.token, 'Bravo')
    engine.submit(room.code, players.c.seat.token, 'Charlie')
    const live = engine.rooms.get(room.code)!
    assert.equal(live.phase, 'vote')
    const alpha = live.answers.find((a) => a.text === 'Alpha')!
    assert.equal(engine.vote(room.code, players.a.seat.token, alpha.id), 'Pick the best answer. Not yours.')
    const bravo = live.answers.find((a) => a.text === 'Bravo')!
    assert.equal(engine.vote(room.code, players.a.seat.token, bravo.id), null)
    assert.equal(engine.vote(room.code, players.b.seat.token, alpha.id), null)
    assert.equal(engine.vote(room.code, players.c.seat.token, alpha.id), null)
    assert.equal(live.phase, 'reveal')
    const riya = live.seats.find((s) => s.name === 'Riya')!
    assert.equal(riya.score, 300)
    const hostView = engine.view(live, 'host', null)
    assert.equal(hostView.answers[0].author !== undefined, true)
  })

  it('lets a phone reclaim its seat with a resume token', () => {
    const { engine } = setup()
    const { room } = engine.createHost()
    const joined = engine.join(room.code, 'Riya')
    assert.ok(!('error' in joined))
    engine.disconnect(room.code, joined.seat.token)
    const resumed = engine.resume(room.code, joined.seat.token)
    assert.ok(!('error' in resumed))
    assert.equal(resumed.seat?.name, 'Riya')
    assert.equal(resumed.seat?.connected, true)
  })
})
