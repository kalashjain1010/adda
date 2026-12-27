import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import Players from '../components/Players'
import Timer from '../components/Timer'
import { clearSession, connect, loadSession, saveSession } from '../net'
import type { PublicState } from '../protocol'

export default function Host() {
  const { code: routeCode } = useParams()
  const navigate = useNavigate()
  const [state, setState] = useState<PublicState | null>(null)
  const [error, setError] = useState('')
  const [rounds, setRounds] = useState<3 | 5>(3)
  const tokenRef = useRef<string | null>(null)
  const codeRef = useRef<string | null>(routeCode ?? null)
  const netRef = useRef<ReturnType<typeof connect> | null>(null)

  useEffect(() => {
    const net = connect({
      onOpen() {
        const code = codeRef.current
        const saved = code ? loadSession(code, 'host') : null
        if (code && saved) net.send({ type: 'resume', code, token: saved.token })
        else net.send({ type: 'host' })
      },
      onWelcome(code, token) {
        tokenRef.current = token
        codeRef.current = code
        saveSession(code, token, 'host')
        if (routeCode !== code) navigate(`/host/${code}`, { replace: true })
      },
      onState(next) {
        setState(next)
        setError('')
      },
      onError(message) {
        setError(message)
      },
      onClosed() {
        if (codeRef.current) clearSession(codeRef.current, 'host')
        navigate('/')
      },
    })
    netRef.current = net
    return () => net.close()
  }, [navigate, routeCode])

  const seated = useMemo(
    () => state?.players.filter((p) => !p.spectator && p.connected).length ?? 0,
    [state],
  )

  if (!state) {
    return (
      <main className="shell host">
        <p className="muted">Opening a room…</p>
        {error ? <p className="error">{error}</p> : null}
      </main>
    )
  }

  const joinUrl = `${location.origin}/play/${state.code}`

  return (
    <main className="shell host">
      <header className="top">
        <Link to="/" className="brand">
          Adda
        </Link>
        <Timer endsAt={state.paused ? null : state.endsAt} />
      </header>

      {state.paused ? <p className="banner">Host disconnected</p> : null}
      {error ? <p className="error">{error}</p> : null}

      {state.phase === 'lobby' ? (
        <section className="stage">
          <p className="eyebrow">Room code</p>
          <p className="code">{state.code}</p>
          <p className="muted">Join at {joinUrl}</p>
          <Players players={state.players} phase={state.phase} />
          <div className="row">
            <label className="rounds">
              Rounds
              <select value={rounds} onChange={(e) => setRounds(Number(e.target.value) as 3 | 5)}>
                <option value={3}>3</option>
                <option value={5}>5</option>
              </select>
            </label>
            <button
              className="btn primary"
              disabled={seated < 3}
              onClick={() => netRef.current?.send({ type: 'start', rounds })}
            >
              Start Punchline
            </button>
          </div>
          {seated < 3 ? <p className="muted">Need at least 3 players to start</p> : null}
        </section>
      ) : null}

      {state.phase === 'write' ? (
        <section className="stage">
          <p className="eyebrow">
            Round {state.round} of {state.rounds}
          </p>
          <h2>{state.prompt}</h2>
          <Players players={state.players} phase={state.phase} />
        </section>
      ) : null}

      {state.phase === 'vote' ? (
        <section className="stage">
          <p className="eyebrow">Vote</p>
          <h2>{state.prompt}</h2>
          <div className="cards">
            {state.answers.map((answer) => (
              <article key={answer.id} className="card">
                {answer.text}
              </article>
            ))}
          </div>
          <Players players={state.players} phase={state.phase} />
        </section>
      ) : null}

      {state.phase === 'reveal' ? (
        <section className="stage">
          <p className="eyebrow">Reveal</p>
          <div className="cards">
            {state.answers.map((answer) => (
              <article key={answer.id} className="card revealed">
                <p>{answer.text}</p>
                <small>
                  {answer.author} · {answer.points} pts
                  {answer.voters?.length ? ` · ${answer.voters.join(', ')}` : ''}
                </small>
              </article>
            ))}
          </div>
          <button className="btn primary" onClick={() => netRef.current?.send({ type: 'next' })}>
            Next
          </button>
        </section>
      ) : null}

      {state.phase === 'score' || state.phase === 'ended' ? (
        <section className="stage">
          <p className="eyebrow">{state.phase === 'ended' ? 'Final' : `Round ${state.round} done`}</p>
          <Players players={state.players} phase={state.phase} />
          {state.phase === 'score' ? (
            <button className="btn primary" onClick={() => netRef.current?.send({ type: 'next' })}>
              Next
            </button>
          ) : (
            <div className="row">
              <button className="btn primary" onClick={() => netRef.current?.send({ type: 'again' })}>
                Play again
              </button>
              <button className="btn" onClick={() => netRef.current?.send({ type: 'close' })}>
                Close room
              </button>
            </div>
          )}
        </section>
      ) : null}
    </main>
  )
}
