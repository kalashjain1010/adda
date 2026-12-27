import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { cleanAnswer, cleanName, makeCode, normalizeCode } from '../server/codes.ts'

describe('codes', () => {
  it('makes a 4-letter code that avoids I and O', () => {
    const code = makeCode(new Set())
    assert.match(code, /^[ABCDEFGHJKLMNPQRSTUVWXYZ]{4}$/)
  })

  it('normalizes join input', () => {
    assert.equal(normalizeCode(' ki te '), 'KITE')
  })

  it('cleans names and answers', () => {
    assert.equal(cleanName('  Riya  '), 'Riya')
    assert.equal(cleanName(''), null)
    assert.equal(cleanAnswer('  hello   world  '), 'hello world')
    assert.equal(cleanAnswer('   '), null)
  })
})
