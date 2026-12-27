const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ'

export function makeCode(taken: Set<string>, random = Math.random): string {
  for (let i = 0; i < 40; i++) {
    let code = ''
    for (let j = 0; j < 4; j++) {
      code += ALPHABET[Math.floor(random() * ALPHABET.length)]
    }
    if (!taken.has(code)) return code
  }
  throw new Error('Could not allocate a room code')
}

export function normalizeCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4)
}

export function cleanName(raw: string): string | null {
  const name = raw.trim().replace(/\s+/g, ' ')
  if (name.length < 1 || name.length > 16) return null
  if (!/^[\p{L}\p{N} ]+$/u.test(name)) return null
  return name
}

export function cleanAnswer(raw: string): string | null {
  const text = raw.trim().replace(/\s+/g, ' ').slice(0, 80)
  return text.length ? text : null
}

export function token(): string {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export function shuffle<T>(items: T[], seed: string): T[] {
  const out = items.slice()
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  for (let i = out.length - 1; i > 0; i--) {
    h ^= h << 13
    h ^= h >>> 17
    h ^= h << 5
    const j = Math.abs(h) % (i + 1)
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}
