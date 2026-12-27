import { useEffect, useState } from 'react'

export default function Timer({ endsAt }: { endsAt: number | null }) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (!endsAt) return
    const id = setInterval(() => setNow(Date.now()), 200)
    return () => clearInterval(id)
  }, [endsAt])
  if (!endsAt) return null
  const left = Math.max(0, Math.ceil((endsAt - now) / 1000))
  return (
    <div className="timer" aria-live="polite">
      {left}s
    </div>
  )
}
