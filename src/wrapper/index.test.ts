import { describe, it, expect, afterEach } from 'vitest'
import { WebSocket } from 'ws'
import { startHub, type Hub } from '../hub/index.js'

const TEST_PORT = 18770

function waitForOpen(ws: WebSocket): Promise<void> {
  return new Promise((resolve, reject) => {
    ws.once('open', resolve)
    ws.once('error', reject)
  })
}

describe('Wrapper connection to Hub', () => {
  let hub: Hub | undefined

  afterEach(async () => {
    if (hub) {
      await hub.close()
      hub = undefined
    }
  })

  it('connects wrapper to hub and registers agent as pending', async () => {
    hub = startHub({ port: TEST_PORT })

    const ws = new WebSocket(
      `ws://localhost:${TEST_PORT}/wrapper?id=agent-123&name=test-agent&role=tester`
    )
    await waitForOpen(ws)

    const participants = hub.store.getParticipants()
    expect(participants).toContainEqual({
      id: 'agent-123',
      type: 'agent',
      name: 'test-agent',
      role: 'tester',
      pending: true,
    })

    ws.close()
  })

  it('removes agent on wrapper disconnect', async () => {
    hub = startHub({ port: TEST_PORT })

    const ws = new WebSocket(
      `ws://localhost:${TEST_PORT}/wrapper?id=agent-123&name=test-agent`
    )
    await waitForOpen(ws)

    expect(hub.store.getParticipants()).toHaveLength(1)

    ws.close()
    await new Promise((r) => setTimeout(r, 50))

    expect(hub.store.getParticipants()).toHaveLength(0)
  })

  it('responds to ping with pong', async () => {
    hub = startHub({ port: TEST_PORT })

    const ws = new WebSocket(
      `ws://localhost:${TEST_PORT}/wrapper?id=agent-123&name=test-agent`
    )
    await waitForOpen(ws)

    const messages: unknown[] = []
    ws.on('message', (data) => {
      messages.push(JSON.parse(data.toString()))
    })

    ws.send(JSON.stringify({ type: 'ping' }))

    await new Promise((r) => setTimeout(r, 50))

    expect(messages).toContainEqual({ type: 'pong' })

    ws.close()
  })

  it('receives notification when message is sent (after ready)', async () => {
    hub = startHub({ port: TEST_PORT })

    // Connect wrapper
    const wrapperWs = new WebSocket(
      `ws://localhost:${TEST_PORT}/wrapper?id=agent-123&name=test-agent`
    )
    await waitForOpen(wrapperWs)

    const notifications: unknown[] = []
    wrapperWs.on('message', (data) => {
      const msg = JSON.parse(data.toString())
      if (msg.type === 'notification') {
        notifications.push(msg)
      }
    })

    // Mark agent as ready (approve from pending)
    hub.store.markReady('test-agent')

    // Connect user
    const userWs = new WebSocket(`ws://localhost:${TEST_PORT}/chat?name=alice`)
    await waitForOpen(userWs)

    // User sends message
    userWs.send(JSON.stringify({ type: 'message', content: 'Hello agent!' }))

    await new Promise((r) => setTimeout(r, 100))

    expect(notifications).toContainEqual({
      type: 'notification',
      mentioned: false,
    })

    userWs.close()
    wrapperWs.close()
  })

  it('receives mentioned notification when agent is mentioned (after ready)', async () => {
    hub = startHub({ port: TEST_PORT })

    // Connect wrapper
    const wrapperWs = new WebSocket(
      `ws://localhost:${TEST_PORT}/wrapper?id=agent-123&name=test-agent`
    )
    await waitForOpen(wrapperWs)

    const notifications: unknown[] = []
    wrapperWs.on('message', (data) => {
      const msg = JSON.parse(data.toString())
      if (msg.type === 'notification') {
        notifications.push(msg)
      }
    })

    // Mark agent as ready (approve from pending)
    hub.store.markReady('test-agent')

    // Connect user
    const userWs = new WebSocket(`ws://localhost:${TEST_PORT}/chat?name=alice`)
    await waitForOpen(userWs)

    // User sends message mentioning agent
    userWs.send(
      JSON.stringify({ type: 'message', content: 'Hey @test-agent!' })
    )

    await new Promise((r) => setTimeout(r, 100))

    expect(notifications).toContainEqual({
      type: 'notification',
      mentioned: true,
    })

    userWs.close()
    wrapperWs.close()
  })

  it('receives identity notification when marked ready', async () => {
    hub = startHub({ port: TEST_PORT })

    // Connect wrapper
    const wrapperWs = new WebSocket(
      `ws://localhost:${TEST_PORT}/wrapper?id=agent-123&name=test-agent&role=tester`
    )
    await waitForOpen(wrapperWs)

    const messages: unknown[] = []
    wrapperWs.on('message', (data) => {
      messages.push(JSON.parse(data.toString()))
    })

    // Mark agent as ready
    hub.store.markReady('test-agent')

    await new Promise((r) => setTimeout(r, 50))

    expect(messages).toContainEqual({
      type: 'identity',
      id: 'agent-123',
      name: 'test-agent',
      role: 'tester',
    })

    wrapperWs.close()
  })
})
