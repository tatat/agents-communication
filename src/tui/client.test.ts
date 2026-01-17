import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { startHub, type Hub } from '../hub/index.js'
import { ChatClient } from './client.js'
import type { Message, Participant } from '../types.js'

const TEST_PORT = 18769

describe('ChatClient', () => {
  let hub: Hub

  beforeEach(() => {
    hub = startHub({ port: TEST_PORT })
  })

  afterEach(async () => {
    await hub.close()
  })

  it('connects to hub and registers user', async () => {
    const client = new ChatClient({
      hubUrl: `ws://localhost:${TEST_PORT}`,
      name: 'alice',
    })

    await client.connect()

    expect(hub.store.getParticipants()).toContainEqual({
      id: 'alice',
      type: 'user',
      name: 'alice',
    })

    client.close()
  })

  it('sends and receives messages', async () => {
    const client = new ChatClient({
      hubUrl: `ws://localhost:${TEST_PORT}`,
      name: 'alice',
    })

    await client.connect()

    const messages: Message[] = []
    client.on('message', (msg) => messages.push(msg))

    client.sendMessage('Hello world')

    // Wait for message to be processed and echoed back
    await new Promise((r) => setTimeout(r, 100))

    expect(messages).toHaveLength(1)
    expect(messages[0].content).toBe('Hello world')
    expect(messages[0].from).toBe('alice')

    client.close()
  })

  it('receives messages from other users', async () => {
    const alice = new ChatClient({
      hubUrl: `ws://localhost:${TEST_PORT}`,
      name: 'alice',
    })
    const bob = new ChatClient({
      hubUrl: `ws://localhost:${TEST_PORT}`,
      name: 'bob',
    })

    await alice.connect()
    await bob.connect()

    const aliceMessages: Message[] = []
    alice.on('message', (msg) => aliceMessages.push(msg))

    bob.sendMessage('Hello from Bob')

    await new Promise((r) => setTimeout(r, 100))

    expect(aliceMessages.some((m) => m.content === 'Hello from Bob')).toBe(true)

    alice.close()
    bob.close()
  })

  it('receives join events', async () => {
    const alice = new ChatClient({
      hubUrl: `ws://localhost:${TEST_PORT}`,
      name: 'alice',
    })

    await alice.connect()

    const joins: Participant[] = []
    alice.on('join', (p) => joins.push(p))

    const bob = new ChatClient({
      hubUrl: `ws://localhost:${TEST_PORT}`,
      name: 'bob',
    })
    await bob.connect()

    await new Promise((r) => setTimeout(r, 100))

    expect(joins.some((p) => p.name === 'bob')).toBe(true)

    alice.close()
    bob.close()
  })

  it('receives leave events', async () => {
    const alice = new ChatClient({
      hubUrl: `ws://localhost:${TEST_PORT}`,
      name: 'alice',
    })
    const bob = new ChatClient({
      hubUrl: `ws://localhost:${TEST_PORT}`,
      name: 'bob',
    })

    await alice.connect()
    await bob.connect()

    const leaves: string[] = []
    alice.on('leave', (id) => leaves.push(id))

    bob.close()

    await new Promise((r) => setTimeout(r, 100))

    expect(leaves).toContain('bob')

    alice.close()
  })

  it('requests and receives participant list', async () => {
    hub.store.addParticipant({ id: 'agent-1', type: 'agent', name: 'bot-a' })

    const alice = new ChatClient({
      hubUrl: `ws://localhost:${TEST_PORT}`,
      name: 'alice',
    })

    await alice.connect()

    const whoResponses: Participant[][] = []
    alice.on('who', (participants) => whoResponses.push(participants))

    alice.requestWho()

    await new Promise((r) => setTimeout(r, 100))

    expect(whoResponses).toHaveLength(1)
    expect(whoResponses[0]).toHaveLength(2) // alice + bot-a

    alice.close()
  })

  it('emits close event on disconnect', async () => {
    const client = new ChatClient({
      hubUrl: `ws://localhost:${TEST_PORT}`,
      name: 'alice',
    })

    await client.connect()

    const closePromise = new Promise<void>((resolve) => {
      client.on('close', resolve)
    })

    client.close()

    await closePromise
  })

  it('exposes name property', () => {
    const client = new ChatClient({
      hubUrl: `ws://localhost:${TEST_PORT}`,
      name: 'alice',
    })

    expect(client.name).toBe('alice')
  })
})
