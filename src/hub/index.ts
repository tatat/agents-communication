import { createServer } from 'node:http'
import { WebSocketServer, WebSocket } from 'ws'
import { Store } from './store.js'
import { createMcpExpressApp, type McpSession } from './mcp.js'
import { Notifier } from './notifier.js'
import type { HubToUserMessage } from '../types.js'

export interface HubOptions {
  port: number
}

export interface Hub {
  store: Store
  close: () => Promise<void>
}

// Validate name: alphanumeric, dash, underscore only, no spaces
function isValidName(name: string): boolean {
  return /^[a-zA-Z0-9_-]+$/.test(name)
}

export function startHub(options: HubOptions): Hub {
  const { port } = options

  const store = new Store()

  // Track MCP sessions for sending notifications
  const mcpSessions = new Map<string, McpSession>()

  // Create express app for MCP
  const app = createMcpExpressApp({
    store,
    sessions: mcpSessions,
    onAgentConnect: (sessionId, agentId, agentName, role) => {
      console.log(
        `Agent connected via MCP: ${agentName} (${agentId})${role ? `, role: ${role}` : ''}`
      )
    },
    onAgentDisconnect: (sessionId, agentId) => {
      console.log(`Agent disconnected: ${agentId}`)
    },
  })

  // Create HTTP server
  const httpServer = createServer(app)

  // Create WebSocket server for users and wrappers
  const wss = new WebSocketServer({ noServer: true })
  const userConnections = new Map<string, WebSocket>()
  const wrapperConnections = new Map<string, WebSocket>()

  // Create notifier for wrapper notifications
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const notifier = new Notifier(store, wrapperConnections)

  // Handle WebSocket upgrade
  httpServer.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url || '/', `http://${req.headers.host}`)

    if (url.pathname === '/chat') {
      const name = url.searchParams.get('name')
      if (!name || !isValidName(name)) {
        socket.write('HTTP/1.1 400 Bad Request\r\n\r\n')
        socket.destroy()
        return
      }

      if (store.isNameTaken(name)) {
        socket.write('HTTP/1.1 409 Conflict\r\n\r\n')
        socket.destroy()
        return
      }

      wss.handleUpgrade(req, socket, head, (ws) => {
        handleUserConnection(ws, name, store, userConnections)
      })
    } else if (url.pathname === '/wrapper') {
      const id = url.searchParams.get('id')
      const name = url.searchParams.get('name')
      const role = url.searchParams.get('role') || undefined

      if (!id || !name || !isValidName(name)) {
        socket.write('HTTP/1.1 400 Bad Request\r\n\r\n')
        socket.destroy()
        return
      }

      if (store.isNameTaken(name)) {
        socket.write('HTTP/1.1 409 Conflict\r\n\r\n')
        socket.destroy()
        return
      }

      wss.handleUpgrade(req, socket, head, (ws) => {
        handleWrapperConnection(ws, id, name, role, store, wrapperConnections)
      })
    } else {
      socket.write('HTTP/1.1 404 Not Found\r\n\r\n')
      socket.destroy()
    }
  })

  // Broadcast messages to users
  store.on('message', (msg) => {
    const payload: HubToUserMessage = { type: 'message', message: msg }
    const data = JSON.stringify(payload)
    for (const ws of userConnections.values()) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(data)
      }
    }
    // Notifications to wrappers are handled by Notifier
  })

  // Broadcast join events
  store.on('join', (participant) => {
    const payload: HubToUserMessage = { type: 'join', participant }
    const data = JSON.stringify(payload)
    for (const ws of userConnections.values()) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(data)
      }
    }
  })

  // Broadcast leave events
  store.on('leave', (id) => {
    const payload: HubToUserMessage = { type: 'leave', id }
    const data = JSON.stringify(payload)
    for (const ws of userConnections.values()) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(data)
      }
    }
  })

  // Broadcast typing events
  store.on('typing', (info, name) => {
    const payload: HubToUserMessage = info
      ? { type: 'typing', name, typing: true }
      : { type: 'typing', name, typing: false }
    const data = JSON.stringify(payload)
    for (const ws of userConnections.values()) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(data)
      }
    }
  })

  // Broadcast approved events
  store.on('ready', (participant) => {
    const payload: HubToUserMessage = {
      type: 'approved',
      name: participant.name,
    }
    const data = JSON.stringify(payload)
    for (const ws of userConnections.values()) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(data)
      }
    }
  })

  // Start server
  httpServer.listen(port, () => {
    console.log(`Hub listening on http://localhost:${port}`)
    console.log(`  Users (WebSocket): ws://localhost:${port}/chat?name=<name>`)
    console.log(
      `  Wrappers (WebSocket): ws://localhost:${port}/wrapper?id=<id>&name=<name>`
    )
    console.log(`  Agents (MCP): http://localhost:${port}/mcp`)
  })

  const close = async () => {
    // Close all WebSocket connections
    for (const client of wss.clients) {
      client.close()
    }

    return new Promise<void>((resolve) => {
      httpServer.close(() => {
        console.log('Hub closed')
        resolve()
      })
    })
  }

  return { store, close }
}

function handleUserConnection(
  ws: WebSocket,
  name: string,
  store: Store,
  userConnections: Map<string, WebSocket>
): void {
  const id = name // For users, id === name
  store.addParticipant({ id, type: 'user', name })
  userConnections.set(id, ws)

  ws.on('message', (data) => {
    try {
      const msg = JSON.parse(data.toString())
      if (msg.type === 'message') {
        store.addMessage(name, msg.content)
      } else if (msg.type === 'who') {
        const payload: HubToUserMessage = {
          type: 'who',
          participants: store.getParticipants(),
        }
        ws.send(JSON.stringify(payload))
      } else if (msg.type === 'approve' && msg.name) {
        store.markReady(msg.name)
      }
    } catch {
      // Ignore invalid messages
    }
  })

  ws.on('close', () => {
    userConnections.delete(id)
    store.removeParticipant(id)
  })
}

function handleWrapperConnection(
  ws: WebSocket,
  id: string,
  name: string,
  role: string | undefined,
  store: Store,
  wrapperConnections: Map<string, WebSocket>
): void {
  // Register agent as pending - needs /ready approval from TUI user
  store.addParticipant({ id, type: 'agent', name, role, pending: true })
  wrapperConnections.set(id, ws)

  // Heartbeat timeout: disconnect if no ping for 60s
  const HEARTBEAT_TIMEOUT = 60000
  let lastPing = Date.now()

  const heartbeatCheck = setInterval(() => {
    if (Date.now() - lastPing > HEARTBEAT_TIMEOUT) {
      console.log(`Agent ${name} (${id}) timed out (no heartbeat for 60s)`)
      ws.close()
    }
  }, 10000) // Check every 10s

  ws.on('message', (data) => {
    try {
      const msg = JSON.parse(data.toString())
      if (msg.type === 'ping') {
        lastPing = Date.now()
        ws.send(JSON.stringify({ type: 'pong' }))
      }
    } catch {
      // Ignore invalid messages
    }
  })

  ws.on('close', () => {
    clearInterval(heartbeatCheck)
    wrapperConnections.delete(id)
    store.removeParticipant(id)
  })
}

// CLI entry point
if (
  process.argv[1] &&
  import.meta.url.endsWith(process.argv[1].replace(/.*\//, ''))
) {
  const port = parseInt(process.env.PORT || '3000', 10)
  const hub = startHub({ port })

  const shutdown = async () => {
    console.log('\nShutting down...')
    await hub.close()
    process.exit(0)
  }

  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
}
