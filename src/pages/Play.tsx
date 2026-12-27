import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import Timer from '../components/Timer'
import { clearSession, connect, loadSession, saveSession } from '../net'
import type { PublicState } from '../protocol'

export default function Play() {
  const { code: routeCode } = useParams()
  const navigate = useNavigate()
  const [code, setCode] = useState(routeCode ?? '')
  const [name, setName] = useState('')
  const [text, setText] = useState('')
  const [state, setState] = useState<PublicState | null>(null)
  const [error, setError] = useState('')
  const netRef = useRef<ReturnType<typeof connect> | null>(null)
  useEffect(() => {
    if (!routeCode) return
    const net = connect({
      onOpen() {
        const saved = loadSession(routeCode, 'player') ?? loadSession(routeCode, 'spectator')
        if (saved) {
          net.send({ type: 'resume', code: routeCode, token: saved.token })
          return
        }
        const pending = sessionStorage.getItem('adda:joinName')
        if (pending) {
          sessionStorage.removeItem('adda:joinName')
          setName(pending)
          net.send({ type: 'join', code: routeCode, name: pending })
        }
      },
      onWelcome(nextCode, token, role) {
        saveSession(nextCode, token, role)
        if (routeCode !== nextCode) navigate(`/play/${nextCode}`, { replace: true })
      },
      onState(next) {
        setState(next)
        setError('')
      },
      onError(message) {
        setError(message)
      },
      onClosed() {
        clearSession(routeCode, 'player')
        clearSession(routeCode, 'spectator')
        setState(null)
        navigate('/play')
      },
    })
    netRef.current = net
    return () => net.close()
  }, [navigate, routeCode])

  function join(event: FormEvent) {
    event.preventDefault()
    const next = code.trim().toUpperCase()
    if (next.length !== 4) return
    if (!routeCode) {
      sessionStorage.setItem('adda:joinName', name)
      navigate(`/play/${next}`)
      return
    }
    netRef.current?.send({
      type: 'join',
      code: next,
      name,
      token: loadSession(next, 'player')?.token ?? loadSession(next, 'spectator')?.token,
    })
  }

  if (!routeCode || !state) {
    return (
      <main className="shell play">
        <Link to="/" className="brand">
          Adda
        </Link>
        <h1>Join with a code</h1>
        <form className="stack" onSubmit={join}>
          <label>
            Room code
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              maxLength={4}
              autoCapitalize="characters"
              autoComplete="off"
            />
          </label>
          <label>
            Your name
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={16} />
          </label>
          {error ? <p className="error">{error}</p> : null}
          <button className="btn primary" type="submit" disabled={code.trim().length !== 4 || !name.trim()}>
            Join with a code
          </button>
        </form>
      </main>
    )
  }

  return (
    <main className="shell play">
      <header className="top">
        <span className="brand">{state.code}</span>
        <Timer endsAt={state.paused ? null : state.endsAt} />
      </header>
      {state.paused ? <p className="banner">Host disconnected</p> : null}
      {error ? <p className="error">{error}</p> : null}
      {state.you.spectator ? <p className="muted">You are watching this match</p> : null}

      {state.phase === 'lobby' ? (
        <section className="stage">
          <h2>Waiting for players</h2>
          <p className="lede">You are in as {state.you.name}.</p>
        </section>
      ) : null}

      {state.phase === 'write' && !state.you.spectator ? (
        <section className="stage">
          <p className="eyebrow">
            Round {state.round} of {state.rounds}
          </p>
          <h2>{state.prompt}</h2>
          {state.you.answer ? (
            <p className="locked">Answer locked</p>
          ) : (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault()
                netRef.current?.send({ type: 'submit', text })
              }}
            >
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                maxLength={80}
                placeholder="Your answer"
                rows={3}
              />
              <button className="btn primary" type="submit">
                Lock answer
              </button>
            </form>
          )}
        </section>
      ) : null}

      {state.phase === 'vote' && !state.you.spectator ? (
        <section className="stage">
          <p className="eyebrow">Vote</p>
          <p className="muted">Pick the best answer. Not yours.</p>
          <div className="cards">
            {state.answers
              .filter((answer) => answer.id !== state.you.answerId)
              .map((answer) => (
                <button
                  key={answer.id}
                  className={`card vote ${state.you.votedFor === answer.id ? 'picked' : ''}`}
                  disabled={Boolean(state.you.votedFor)}
                  onClick={() => netRef.current?.send({ type: 'vote', answerId: answer.id })}
                >
                  {answer.text}
                </button>
              ))}
          </div>
        </section>
      ) : null}

      {state.phase === 'reveal' || state.phase === 'score' || state.phase === 'ended' ? (
        <section className="stage">
          <p className="eyebrow">{state.phase === 'ended' ? 'Final' : 'Scores'}</p>
          <ol className="scores">
            {[...state.players]
              .filter((p) => !p.spectator)
              .sort((a, b) => b.score - a.score)
              .map((player) => (
                <li key={player.id}>
                  <span>{player.name}</span>
                  <b>{player.score}</b>
                </li>
              ))}
          </ol>
          {state.you.answer ? <p className="muted">Your answer: {state.you.answer}</p> : null}
        </section>
      ) : null}
    </main>
  )
}
