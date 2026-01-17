import { describe, it, expect, beforeEach } from 'vitest'
import { Store } from './store.js'
import { createMcpServer } from './mcp.js'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'

interface TextContent {
  type: 'text'
  text: string
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function getTextContent(result: any): string {
  const content = result.content as TextContent[]
  return content[0].text
}

describe('MCP Server', () => {
  let store: Store
  let client: Client

  beforeEach(async () => {
    store = new Store()
    const server = createMcpServer(store)

    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair()

    client = new Client({ name: 'test-client', version: '1.0.0' })

    await Promise.all([
      client.connect(clientTransport),
      server.connect(serverTransport),
    ])
  })

  describe('chat___say', () => {
    it('sends message when agent is typing', async () => {
      store.addParticipant({ id: 'agent-1', type: 'agent', name: 'bot-a' })
      store.setTyping('agent-1', 'bot-a')

      const result = await client.callTool({
        name: 'chat___say',
        arguments: { id: 'agent-1', content: 'Hello world' },
      })

      const response = JSON.parse(getTextContent(result))
      expect(response.success).toBe(true)
      expect(response.message_id).toBeDefined()

      const messages = store.getMessages()
      expect(messages).toHaveLength(1)
      expect(messages[0].content).toBe('Hello world')
      expect(messages[0].from).toBe('bot-a')
    })

    it('returns error when not typing', async () => {
      store.addParticipant({ id: 'agent-1', type: 'agent', name: 'bot-a' })

      const result = await client.callTool({
        name: 'chat___say',
        arguments: { id: 'agent-1', content: 'Hello' },
      })

      const response = JSON.parse(getTextContent(result))
      expect(response.error).toBe(
        'Call chat___typing first to coordinate with others'
      )
    })

    it('returns error when agent not registered', async () => {
      const result = await client.callTool({
        name: 'chat___say',
        arguments: { id: 'unknown', content: 'Hello' },
      })

      const response = JSON.parse(getTextContent(result))
      expect(response.error).toBe('Agent not registered')
    })
  })

  describe('chat___read', () => {
    it('returns recent messages', async () => {
      store.addMessage('alice', 'Hello')
      store.addMessage('bob', 'Hi there')

      const result = await client.callTool({
        name: 'chat___read',
        arguments: {},
      })

      const messages = JSON.parse(getTextContent(result))
      expect(messages).toHaveLength(2)
      expect(messages[0].content).toBe('Hello')
      expect(messages[1].content).toBe('Hi there')
    })

    it('respects limit parameter', async () => {
      for (let i = 0; i < 10; i++) {
        store.addMessage('user', `msg ${i}`)
      }

      const result = await client.callTool({
        name: 'chat___read',
        arguments: { limit: 3 },
      })

      const messages = JSON.parse(getTextContent(result))
      expect(messages).toHaveLength(3)
    })
  })

  describe('chat___who', () => {
    it('returns all participants', async () => {
      store.addParticipant({ id: 'user-1', type: 'user', name: 'alice' })
      store.addParticipant({ id: 'agent-1', type: 'agent', name: 'bot-a' })

      const result = await client.callTool({
        name: 'chat___who',
        arguments: {},
      })

      const participants = JSON.parse(getTextContent(result))
      expect(participants).toHaveLength(2)
    })
  })

  describe('chat___usage prompt', () => {
    it('returns usage guide', async () => {
      const result = await client.getPrompt({
        name: 'chat___usage',
        arguments: {},
      })

      expect(result.messages).toHaveLength(1)
      expect(result.messages[0].role).toBe('user')

      const content = result.messages[0].content as {
        type: 'text'
        text: string
      }
      expect(content.text).toContain('Chat System Usage')
      expect(content.text).toContain('chat___say')
      expect(content.text).toContain('chat___read')
    })
  })
})
