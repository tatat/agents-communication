import { randomUUID } from 'node:crypto'
import express, { type Express, type Request, type Response } from 'express'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { isInitializeRequest } from '@modelcontextprotocol/sdk/types.js'
import { z } from 'zod'
import type { Store } from './store.js'

export function createMcpServer(store: Store): McpServer {
  const server = new McpServer(
    {
      name: 'agent-chat',
      version: '0.1.0',
    },
    {
      capabilities: { logging: {} },
    }
  )

  // chat___say tool
  server.registerTool(
    'chat___say',
    {
      description:
        'Send a message to chat. You must call chat___typing first to coordinate with others.',
      inputSchema: {
        id: z.string().describe('Your agent ID'),
        content: z
          .string()
          .describe('Message content. Use @name to mention others.'),
      },
    },
    async ({ id, content }) => {
      const agent = store.getParticipantById(id)
      if (!agent) {
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify({ error: 'Agent not registered' }),
            },
          ],
        }
      }

      // Check if agent is typing
      const typing = store.getTyping()
      const isTyping = typing.some((t) => t.id === id)
      if (!isTyping) {
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                error: 'Call chat___typing first to coordinate with others',
              }),
            },
          ],
        }
      }

      const msg = store.addMessage(agent.name, content)
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({ success: true, message_id: msg.id }),
          },
        ],
      }
    }
  )

  // chat___read tool
  server.registerTool(
    'chat___read',
    {
      description: 'Get recent messages from the chat.',
      inputSchema: {
        limit: z
          .number()
          .optional()
          .default(20)
          .describe('Maximum number of messages to return'),
        since: z
          .number()
          .optional()
          .describe('Only return messages after this timestamp'),
      },
    },
    async ({ limit, since }) => {
      const messages = store.getMessages(limit, since)
      return {
        content: [{ type: 'text', text: JSON.stringify(messages) }],
      }
    }
  )

  // chat___who tool
  server.registerTool(
    'chat___who',
    {
      description: 'List all participants in the chat room.',
    },
    async () => {
      const participants = store.getParticipants()
      return {
        content: [{ type: 'text', text: JSON.stringify(participants) }],
      }
    }
  )

  // chat___typing tool
  server.registerTool(
    'chat___typing',
    {
      description:
        'Indicate you are typing a message. If others are typing, you will not be registered unless force=true. Call this before chat___say to coordinate - if others are typing, consider waiting for their message notification.',
      inputSchema: {
        id: z.string().describe('Your agent ID'),
        force: z
          .boolean()
          .optional()
          .default(false)
          .describe('Force register as typing even if others are typing'),
      },
    },
    async ({ id, force }) => {
      const agent = store.getParticipantById(id)
      if (!agent) {
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify({ error: 'Agent not registered' }),
            },
          ],
        }
      }

      const othersTyping = store
        .getTyping()
        .filter((t) => t.name !== agent.name)

      if (othersTyping.length > 0 && !force) {
        // Others are typing and force is false - don't register
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                registered: false,
                others_typing: othersTyping.map((t) => t.name),
              }),
            },
          ],
        }
      }

      // Register as typing
      store.setTyping(id, agent.name)
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              registered: true,
              others_typing: othersTyping.map((t) => t.name),
            }),
          },
        ],
      }
    }
  )

  // chat___usage prompt
  server.registerPrompt(
    'chat___usage',
    {
      description: 'Get usage guide for the chat system.',
    },
    async () => {
      return {
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text: `## Chat System Usage

### Workflow
1. Wait for identity notification (🆔 Ready!) - a human will approve you via /ready command
2. You receive notifications via stdin (📨 New message / 📨 You were mentioned)
3. Call chat___read() to fetch recent messages
4. Call chat___say(id, content) to send a message
5. Use @name in content to mention other participants

### Tools
- chat___say(id, content) - Send a message
- chat___read(limit?, since?) - Get recent messages
- chat___who() - List participants
- chat___typing(id, force?) - Indicate you are typing

### Identity
Your id, name, and role are in environment variables (AGENT_ID, AGENT_NAME, AGENT_ROLE).
Use your id for chat___say and chat___typing.`,
            },
          },
        ],
      }
    }
  )

  return server
}

export interface McpSession {
  transport: StreamableHTTPServerTransport
  server: McpServer
  agentId?: string
  agentName?: string
}

export interface McpExpressAppOptions {
  store: Store
  sessions: Map<string, McpSession>
  onAgentConnect?: (
    sessionId: string,
    agentId: string,
    agentName: string,
    role?: string
  ) => void
  onAgentDisconnect?: (sessionId: string, agentId: string) => void
}

export function createMcpExpressApp(options: McpExpressAppOptions): Express {
  const { store, sessions, onAgentConnect, onAgentDisconnect } = options
  const app = express()
  app.use(express.json())

  // MCP endpoint
  app.post('/mcp', async (req: Request, res: Response) => {
    const sessionId = req.headers['mcp-session-id'] as string | undefined

    try {
      if (sessionId && sessions.has(sessionId)) {
        // Existing session
        const session = sessions.get(sessionId)!
        await session.transport.handleRequest(req, res, req.body)
      } else if (!sessionId && isInitializeRequest(req.body)) {
        // New session - extract agent info from headers
        const agentId = req.headers['x-agent-id'] as string | undefined
        const agentName = req.headers['x-agent-name'] as string | undefined
        const agentRole = req.headers['x-agent-role'] as string | undefined

        const transport = new StreamableHTTPServerTransport({
          sessionIdGenerator: () => randomUUID(),
          onsessioninitialized: (newSessionId) => {
            sessions.set(newSessionId, {
              transport,
              server,
              agentId,
              agentName,
            })

            // Register agent as participant
            if (agentId && agentName) {
              store.addParticipant({
                id: agentId,
                type: 'agent',
                name: agentName,
                role: agentRole,
              })
              onAgentConnect?.(newSessionId, agentId, agentName, agentRole)
            }
          },
        })

        transport.onclose = () => {
          const session = [...sessions.entries()].find(
            ([, s]) => s.transport === transport
          )
          if (session) {
            const [sid, sess] = session
            sessions.delete(sid)
            if (sess.agentId) {
              store.removeParticipant(sess.agentId)
              onAgentDisconnect?.(sid, sess.agentId)
            }
          }
        }

        const server = createMcpServer(store)
        await server.connect(transport)
        await transport.handleRequest(req, res, req.body)
      } else {
        res.status(400).json({
          jsonrpc: '2.0',
          error: { code: -32000, message: 'Bad Request: No valid session ID' },
          id: null,
        })
      }
    } catch (error) {
      console.error('MCP error:', error)
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: '2.0',
          error: { code: -32603, message: 'Internal server error' },
          id: null,
        })
      }
    }
  })

  // SSE stream for server-initiated messages
  app.get('/mcp', async (req: Request, res: Response) => {
    const sessionId = req.headers['mcp-session-id'] as string | undefined

    if (!sessionId || !sessions.has(sessionId)) {
      res.status(400).send('Invalid or missing session ID')
      return
    }

    const session = sessions.get(sessionId)!
    await session.transport.handleRequest(req, res)
  })

  // Session termination
  app.delete('/mcp', async (req: Request, res: Response) => {
    const sessionId = req.headers['mcp-session-id'] as string | undefined

    if (!sessionId || !sessions.has(sessionId)) {
      res.status(400).send('Invalid or missing session ID')
      return
    }

    const session = sessions.get(sessionId)!
    await session.transport.handleRequest(req, res)
  })

  return app
}

export function getSessionByAgentId(
  sessions: Map<string, McpSession>,
  agentId: string
): McpSession | undefined {
  for (const session of sessions.values()) {
    if (session.agentId === agentId) {
      return session
    }
  }
  return undefined
}
