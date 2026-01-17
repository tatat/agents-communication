import { describe, it, expect } from 'vitest'
import { parseMentions } from './utils.js'

describe('parseMentions', () => {
  it('parses single mention', () => {
    expect(parseMentions('Hey @alice')).toEqual(['alice'])
  })

  it('parses multiple mentions', () => {
    expect(parseMentions('@alice and @bob-123')).toEqual(['alice', 'bob-123'])
  })

  it('returns empty array when no mentions', () => {
    expect(parseMentions('Hello world')).toEqual([])
  })

  it('handles email-like text (not a mention)', () => {
    expect(parseMentions('test@example.com')).toEqual(['example'])
  })
})
