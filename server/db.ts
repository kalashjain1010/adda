import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

export type SnapshotStore = {
  load(): unknown[]
  save(code: string, json: string, updatedAt: number): void
  remove(code: string): void
  sweep(before: number): void
}

export function openStore(path: string): SnapshotStore {
  mkdirSync(dirname(path), { recursive: true })
  const db = new DatabaseSync(path)
  db.exec(`
    CREATE TABLE IF NOT EXISTS rooms (
      code TEXT PRIMARY KEY,
      json TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    )
  `)
  const loadStmt = db.prepare('SELECT json FROM rooms')
  const saveStmt = db.prepare(
    'INSERT INTO rooms (code, json, updated_at) VALUES (?, ?, ?) ON CONFLICT(code) DO UPDATE SET json = excluded.json, updated_at = excluded.updated_at',
  )
  const removeStmt = db.prepare('DELETE FROM rooms WHERE code = ?')
  const sweepStmt = db.prepare('DELETE FROM rooms WHERE updated_at < ?')

  return {
    load() {
      return loadStmt.all().map((row) => JSON.parse(String((row as { json: string }).json)))
    },
    save(code, json, updatedAt) {
      saveStmt.run(code, json, updatedAt)
    },
    remove(code) {
      removeStmt.run(code)
    },
    sweep(before) {
      sweepStmt.run(before)
    },
  }
}

export function memoryStore(): SnapshotStore {
  const map = new Map<string, { json: string; updatedAt: number }>()
  return {
    load() {
      return [...map.values()].map((row) => JSON.parse(row.json))
    },
    save(code, json, updatedAt) {
      map.set(code, { json, updatedAt })
    },
    remove(code) {
      map.delete(code)
    },
    sweep(before) {
      for (const [code, row] of map) {
        if (row.updatedAt < before) map.delete(code)
      }
    },
  }
}
