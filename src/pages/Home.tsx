import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'

export default function Home() {
  const navigate = useNavigate()
  const [code, setCode] = useState('')

  function join(event: FormEvent) {
    event.preventDefault()
    const next = code.trim().toUpperCase()
    if (next.length === 4) navigate(`/play/${next}`)
  }

  return (
    <main className="shell home">
      <div className="home-grid">
        <section>
          <p className="eyebrow">Living-room games</p>
          <h1>Adda</h1>
          <p className="lede">The TV is the game. Phones are the controllers.</p>
          <ol className="how">
            <li>Open Host a room on the shared screen.</li>
            <li>Friends open this page on their phones and enter the code.</li>
            <li>Play Punchline: write, vote, laugh, repeat.</li>
          </ol>
        </section>
        <div className="panel home-actions">
          <Link className="btn primary" to="/host">
            Host a room
          </Link>
          <form className="join-form" onSubmit={join}>
            <label>
              Room code
              <input
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                maxLength={4}
                autoCapitalize="characters"
                autoComplete="off"
                spellCheck={false}
                placeholder="KITE"
              />
            </label>
            <button className="btn" type="submit" disabled={code.trim().length !== 4}>
              Join with a code
            </button>
          </form>
        </div>
      </div>
    </main>
  )
}
