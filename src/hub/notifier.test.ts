import { describe, it, expect, vi, beforeEach } from 'vitest'
import { WebSocket } from 'ws'
import { Store } from './store.js'
import { Notifier } from './notifier.js'

describe('Notifier', () => {
  let store: Store
  let wrapperConnections: Map<string, WebSocket>

  beforeEach(() => {
    store = new Store()
    wrapperConnections = new Map()
  })

  it('sends notification to wrappers when message is added', () => {
    const mockWs = {
      readyState: WebSocket.OPEN,
      send: vi.fn(),
    } as unknown as WebSocket

    store.addParticipant({ id: 'agent-1', type: 'agent', name: 'agent-a' })
    wrapperConnections.set('agent-1', mockWs)

    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const notifier = new Notifier(store, wrapperConnections)

    store.addMessage('user', 'Hello everyone!')

    expect(mockWs.send).toHaveBeenCalledWith(
      JSON.stringify({ type: 'notification', mentioned: false })
    )
  })

  it('sends mentioned notification when agent is mentioned', () => {
    const mockWs = {
      readyState: WebSocket.OPEN,
      send: vi.fn(),
    } as unknown as WebSocket

    store.addParticipant({ id: 'agent-1', type: 'agent', name: 'agent-a' })
    wrapperConnections.set('agent-1', mockWs)

    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const notifier = new Notifier(store, wrapperConnections)

    store.addMessage('user', 'Hey @agent-a, check this out!')

    expect(mockWs.send).toHaveBeenCalledWith(
      JSON.stringify({ type: 'notification', mentioned: true })
    )
  })

  it('does not notify the sender', () => {
    const mockWs = {
      readyState: WebSocket.OPEN,
      send: vi.fn(),
    } as unknown as WebSocket

    store.addParticipant({ id: 'agent-1', type: 'agent', name: 'agent-a' })
    wrapperConnections.set('agent-1', mockWs)

    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const notifier = new Notifier(store, wrapperConnections)

    store.addMessage('agent-a', 'I am sending this!')

    expect(mockWs.send).not.toHaveBeenCalled()
  })

  it('does not send to closed connections', () => {
    const mockWs = {
      readyState: WebSocket.CLOSED,
      send: vi.fn(),
    } as unknown as WebSocket

    store.addParticipant({ id: 'agent-1', type: 'agent', name: 'agent-a' })
    wrapperConnections.set('agent-1', mockWs)

    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const notifier = new Notifier(store, wrapperConnections)

    store.addMessage('user', 'Hello!')

    expect(mockWs.send).not.toHaveBeenCalled()
  })
})
