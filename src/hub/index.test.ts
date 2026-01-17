import { describe, it, expect, afterEach } from 'vitest'
import { WebSocket } from 'ws'
import { startHub, type Hub } from './index.js'

const TEST_PORT = 18766

function waitForOpen(ws: WebSocket): Promise<void> {
  return new Promise((resolve, reject) => {
    ws.once('open', resolve)
    ws.once('error', reject)
  })
}

describe('Hub', () => {
  let hub: Hub | undefined

  afterEach(async () => {
    if (hub) {
      await hub.close()
      hub = undefined
    }
  })

  it('starts and accepts user connections', async () => {
    hub = startHub({ port: TEST_PORT })

    const ws = new WebSocket(`ws://localhost:${TEST_PORT}/chat?name=alice`)
    await waitForOpen(ws)

    expect(hub.store.getParticipants()).toContainEqual({
      id: 'alice',
      type: 'user',
      name: 'alice',
    })

    ws.close()
  })

  it('broadcasts messages to users', async () => {
    hub = startHub({ port: TEST_PORT })

    const ws = new WebSocket(`ws://localhost:${TEST_PORT}/chat?name=alice`)
    await waitForOpen(ws)

    const messages: unknown[] = []
    ws.on('message', (data) => {
      messages.push(JSON.parse(data.toString()))
    })

    ws.send(JSON.stringify({ type: 'message', content: 'Hello world' }))

    await new Promise((r) => setTimeout(r, 100))

    const msgEvent = messages.find(
      (m) =>
        typeof m === 'object' &&
        m !== null &&
        'type' in m &&
        (m as { type: string }).type === 'message'
    )
    expect(msgEvent).toBeDefined()

    ws.close()
  })

  it('responds to who request', async () => {
    hub = startHub({ port: TEST_PORT })

    const ws = new WebSocket(`ws://localhost:${TEST_PORT}/chat?name=alice`)
    await waitForOpen(ws)

    const messages: unknown[] = []
    ws.on('message', (data) => {
      messages.push(JSON.parse(data.toString()))
    })

    ws.send(JSON.stringify({ type: 'who' }))

    await new Promise((r) => setTimeout(r, 100))

    const whoResponse = messages.find(
      (m) =>
        typeof m === 'object' &&
        m !== null &&
        'type' in m &&
        (m as { type: string }).type === 'who'
    )
    expect(whoResponse).toBeDefined()

    ws.close()
  })

  it('closes gracefully', async () => {
    hub = startHub({ port: TEST_PORT })

    const ws = new WebSocket(`ws://localhost:${TEST_PORT}/chat?name=alice`)
    await waitForOpen(ws)

    await hub.close()
    hub = undefined

    // Connection should be closed
    await new Promise((r) => setTimeout(r, 50))
    expect(ws.readyState).toBe(WebSocket.CLOSED)
  })
})
