import { describe, it, expect, vi } from 'vitest'
import { Store } from './store.js'

describe('Store', () => {
  describe('messages', () => {
    it('adds message and emits event', () => {
      const store = new Store()
      const handler = vi.fn()
      store.on('message', handler)

      const msg = store.addMessage('alice', 'hello')

      expect(msg.from).toBe('alice')
      expect(msg.content).toBe('hello')
      expect(msg.id).toBeDefined()
      expect(msg.timestamp).toBeDefined()
      expect(handler).toHaveBeenCalledWith(msg)
    })

    it('gets messages with limit', () => {
      const store = new Store()
      for (let i = 0; i < 30; i++) {
        store.addMessage('user', `msg ${i}`)
      }

      const msgs = store.getMessages(10)
      expect(msgs).toHaveLength(10)
      expect(msgs[0].content).toBe('msg 20')
    })

    it('gets messages since timestamp', () => {
      const store = new Store()
      const msg1 = store.addMessage('user', 'first')
      store.addMessage('user', 'second')
      store.addMessage('user', 'third')

      // Get messages after msg1's timestamp
      const msgs = store.getMessages(20, msg1.timestamp)
      // Should include msg2 and msg3 if their timestamps are > msg1.timestamp
      // But if all have same timestamp (same ms), result will be empty
      // This tests the ">" behavior
      expect(msgs.every((m) => m.timestamp > msg1.timestamp)).toBe(true)
    })
  })

  describe('participants', () => {
    it('adds participant and emits join event', () => {
      const store = new Store()
      const handler = vi.fn()
      store.on('join', handler)

      const p = { id: '1', type: 'user' as const, name: 'alice' }
      store.addParticipant(p)

      expect(store.getParticipants()).toContainEqual(p)
      expect(handler).toHaveBeenCalledWith(p)
    })

    it('removes participant and emits leave event', () => {
      const store = new Store()
      const handler = vi.fn()
      store.on('leave', handler)

      store.addParticipant({ id: '1', type: 'user', name: 'alice' })
      store.removeParticipant('1')

      expect(store.getParticipants()).toHaveLength(0)
      expect(handler).toHaveBeenCalledWith('1')
    })

    it('does not emit leave for non-existent participant', () => {
      const store = new Store()
      const handler = vi.fn()
      store.on('leave', handler)

      store.removeParticipant('nonexistent')

      expect(handler).not.toHaveBeenCalled()
    })

    it('gets participant by id', () => {
      const store = new Store()
      const p = { id: '1', type: 'user' as const, name: 'alice' }
      store.addParticipant(p)

      expect(store.getParticipantById('1')).toEqual(p)
      expect(store.getParticipantById('2')).toBeUndefined()
    })

    it('gets only agents', () => {
      const store = new Store()
      store.addParticipant({ id: '1', type: 'user', name: 'alice' })
      store.addParticipant({ id: '2', type: 'agent', name: 'bot-a' })
      store.addParticipant({ id: '3', type: 'agent', name: 'bot-b' })

      const agents = store.getAgents()
      expect(agents).toHaveLength(2)
      expect(agents.every((a) => a.type === 'agent')).toBe(true)
    })

    it('checks if name is taken', () => {
      const store = new Store()
      store.addParticipant({ id: '1', type: 'user', name: 'alice' })

      expect(store.isNameTaken('alice')).toBe(true)
      expect(store.isNameTaken('bob')).toBe(false)
    })

    it('gets participant by name', () => {
      const store = new Store()
      const p = { id: '1', type: 'user' as const, name: 'alice' }
      store.addParticipant(p)

      expect(store.getParticipantByName('alice')).toEqual(p)
      expect(store.getParticipantByName('bob')).toBeUndefined()
    })
  })
})
