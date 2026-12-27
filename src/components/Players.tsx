import type { PublicPlayer } from '../protocol'

export default function Players({
  players,
  phase,
}: {
  players: PublicPlayer[]
  phase: string
}) {
  if (!players.length) return <p className="muted">Waiting for players</p>
  return (
    <ul className="players">
      {players.map((player) => (
        <li key={player.id} className={player.connected ? '' : 'off'}>
          <span className="dot" />
          <strong>{player.name}</strong>
          {player.spectator ? <em>watching</em> : null}
          {phase === 'write' && player.locked ? <em>locked</em> : null}
          {phase === 'vote' && player.voted ? <em>voted</em> : null}
          <b>{player.score}</b>
        </li>
      ))}
    </ul>
  )
}
