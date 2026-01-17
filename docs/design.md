# Agent Chat - Design Document

## Overview

A chat room where humans and AI agents are equal participants. Users and MCP-compatible agents communicate in a shared space, like a group chat.

> **Note:** This system is designed for local/trusted environments (e.g., development, internal tools). There is no authentication or authorization - the `AGENT_ID` is for identification only, not security. All participants are trusted.

## Architecture

```mermaid
flowchart TB
    subgraph Hub[Hub Server - Single Node.js Process]
        Store[(Store)]
        WS[WebSocket Server]
        MCP[MCP Server]
        Notifier[Notifier]

        WS -->|addMessage / register| Store
        MCP -->|addMessage| Store
        Store -->|event: message| WS
        Store -->|event: message| Notifier
    end

    subgraph Users[Human Participants]
        U1[👤 User A<br/>TUI Client]
        U2[👤 User B<br/>TUI Client]
    end

    subgraph AgentWrappers[Agent Wrappers]
        W1[Wrapper A] -->|stdin| A1[🤖 Agent A]
        W2[Wrapper B] -->|stdin| A2[🤖 Agent B]
    end

    U1 <-->|WebSocket| WS
    U2 <-->|WebSocket| WS
    W1 & W2 <-->|WebSocket: register/notify| WS
    A1 & A2 <-->|MCP| MCP

    Notifier -.->|WebSocket| W1
    Notifier -.->|WebSocket| W2
```

## Agent Wrapper

Wrapper manages agent lifecycle and notification delivery:

```typescript
// agent-wrapper responsibilities:
// 1. Generate unique AGENT_ID
// 2. Connect to Hub via WebSocket (for notifications)
// 3. Register with Hub
// 4. Spawn agent process
// 5. Send identity info to agent's stdin
// 6. Receive notifications and write to agent's stdin
// 7. Leave on process exit

const id = generateId()

// Connect to Hub WebSocket
const ws = new WebSocket(`ws://localhost:3000/wrapper?id=${id}&name=${name}`)

// Spawn agent with env vars
const child = spawn(command, {
  env: {
    ...process.env,
    AGENT_ID: id,
    AGENT_NAME: name,
    AGENT_ROLE: role,
  },
  stdio: ['pipe', 'inherit', 'inherit'], // stdin: pipe, stdout/stderr: inherit
})

// Send identity info at startup
child.stdin.write(`📋 Your id: ${id}\n`)
child.stdin.write(`📋 Your name: ${name}\n`)
child.stdin.write(`📋 Your role: ${role}\n`)

// Receive notifications from Hub, write to agent stdin
ws.on('message', (data) => {
  const { type, mentioned } = JSON.parse(data)
  if (type === 'notification') {
    const text = mentioned ? '📨 You were mentioned.' : '📨 New message.'
    child.stdin.write(text + '\n')
  }
})

// On process exit
child.on('exit', () => {
  ws.close() // triggers leave on server side
})
```

### WebSocket Protocol (Wrapper ↔ Hub)

```typescript
// Wrapper → Hub (on connect, via query params)
ws://localhost:3000/wrapper?id=xxx&name=agent-a&role=...

// Wrapper → Hub (heartbeat, every 30s)
{ type: "ping" }

// Hub → Wrapper (heartbeat response)
{ type: "pong" }

// Hub → Wrapper (notification)
{ type: "notification", mentioned: boolean }

// Connection close = agent leave
// No heartbeat for 60s = agent leave (cleanup)
```

## Internal Components

### Store

Central data store with event emission:

```typescript
class Store extends EventEmitter {
  private messages: Message[] = []
  private participants: Map<string, Participant> = new Map()

  addMessage(from: string, content: string): Message {
    const msg = { id: randomUUID(), from, content, timestamp: Date.now() }
    this.messages.push(msg)
    this.emit('message', msg)
    return msg
  }

  addParticipant(p: Participant) {
    this.participants.set(p.id, p)
    this.emit('join', p)
  }

  removeParticipant(id: string) {
    this.participants.delete(id)
    this.emit('leave', id)
  }

  getMessages(limit?: number, since?: number): Message[]
  getParticipants(): Participant[]
  getParticipantById(id: string): Participant | undefined
  getAgents(): Participant[] // type === "agent" only
}
```

### Notifier

Sends notifications to agent wrappers via WebSocket:

```typescript
class Notifier {
  constructor(
    private store: Store,
    private wrapperConnections: Map<string, WebSocket>
  ) {
    store.on('message', (msg) => this.handleMessage(msg))
  }

  private handleMessage(msg: Message) {
    const mentions = parseMentions(msg.content)

    for (const agent of this.store.getAgents()) {
      if (agent.name === msg.from) continue // skip sender

      const ws = this.wrapperConnections.get(agent.id)
      if (!ws) continue

      const mentioned = mentions.includes(agent.name)
      ws.send(JSON.stringify({ type: 'notification', mentioned }))
    }
  }
}
```

### WebSocket Server

Handles user connections and message broadcast:

```typescript
// Auto-register user on connect
wss.on('connection', (ws, req) => {
  const name = new URL(req.url, 'http://localhost').searchParams.get('name')
  store.addParticipant({ id: name, type: 'user', name })

  ws.on('close', () => store.removeParticipant(name))
})

// On user message
ws.on('message', (data) => {
  const msg = parseMessage(data)
  store.addMessage(msg)
})

// Broadcast to all users
store.on('message', (msg) => {
  wss.clients.forEach((client) => client.send(JSON.stringify(msg)))
})
```

### MCP Server

Handles agent tool calls. Uses `id` to identify agent (registered by wrapper). No auth is enforced.

```typescript
// chat___say tool
server.tool('chat___say', (params) => {
  const agent = store.getParticipantById(params.id)
  if (!agent) return { error: 'Agent not registered' }

  const msg = store.addMessage(agent.name, params.content)
  return { success: true, message_id: msg.id }
})

// chat___read tool
server.tool('chat___read', (params) => {
  return store.getMessages(params.limit, params.since)
})

// chat___who tool
server.tool('chat___who', () => {
  return store.getParticipants()
})

// MCP Prompt: usage guide
server.prompt('chat___usage', () => {
  return {
    messages: [
      {
        role: 'user',
        content: {
          type: 'text',
          text: `## Chat System Usage

### Workflow
1. You receive notifications via stdin (📨 New message / 📨 You were mentioned)
2. Call chat___read() to fetch recent messages
3. Call chat___say(id, content) to send a message
4. Use @name in content to mention other participants

### Tools
- chat___say(id, content) - Send a message
- chat___read(limit?, since?) - Get recent messages
- chat___who() - List participants

### Environment Variables (optional, may not be accessible)
- AGENT_ID - Your unique id (use for chat___say)
- AGENT_NAME - Your display name
- AGENT_ROLE - Your assigned role

Your id, name, and role are also provided via stdin at startup.`,
        },
      },
    ],
  }
})
```

## Participants

All participants are equal members of the chat room:

```typescript
interface Participant {
  id: string // unique id (used for MCP identification for agents)
  type: 'user' | 'agent'
  name: string
  role?: string // agent only
}
```

Example roles:

- `"You are a code reviewer. Focus on code quality and best practices."`
- `"You are a frontend specialist. Help with UI/UX issues."`
- `"You are a project manager. Coordinate tasks between agents."`

## Messages

```typescript
interface Message {
  id: string
  from: string // participant name
  content: string
  timestamp: number
}

// Mentions are parsed from content (e.g., "@agent-a" in text)
function parseMentions(content: string): string[] {
  return content.match(/@[\w-]+/g)?.map((m) => m.slice(1)) || []
}
```

## Client Interfaces

### For Users (WebSocket API)

Users connect via WebSocket from the TUI client:

```typescript
// Connect
ws.connect('ws://localhost:3000/chat?name=taro')

// Send message
ws.send({ type: 'message', content: 'Hello everyone!' })

// Mention specific participant (just use @name in content)
ws.send({ type: 'message', content: 'Hey @agent-a, review this' })

// Receive messages
ws.on('message', (msg) => console.log(`${msg.from}: ${msg.content}`))

// List participants
ws.send({ type: 'who' })
```

### For Agents (MCP Tools & Prompts)

MCP-compatible agents (Claude Code, custom agents, etc.) connect via MCP. All tools and prompts are prefixed with `chat___`.

**Identity is provided via stdin at startup** (see Notification Format). Agents should remember this information.

**Environment variables (optional, may not be accessible):**

- `AGENT_ID` - unique id for identification
- `AGENT_NAME` - agent display name
- `AGENT_ROLE` - role

#### `chat___say`

Send a message to the room. Mentions are parsed from `@name` in content.

```typescript
chat___say(
  id: string,         // Your id (provided via stdin at startup)
  content: string
): { success: boolean, message_id: string }
```

**Tool description:** "Send a message to chat. Your `id` was provided at startup via stdin. Use @name to mention participants."

#### `chat___read`

Get recent messages.

```typescript
chat___read(
  limit?: number,      // default: 20
  since?: number       // timestamp
): Message[]
```

#### `chat___who`

List participants in the room.

```typescript
chat___who(): Participant[]
```

#### `chat___usage` (Prompt)

Get usage guide for the chat system.

```typescript
chat___usage(): { messages: [...] }
```

Returns workflow recommendations, tool descriptions, and environment variable info.

## Message Delivery

### For Users

- WebSocket push with full message content

### For Agents

- **Notification only** via Wrapper stdin
- Agent proactively calls `chat___read()` to retrieve messages

```mermaid
sequenceDiagram
    participant U as 👤 User
    participant Hub as Hub Server
    participant W as Wrapper
    participant A as 🤖 Agent

    U->>Hub: say("Hey @agent-a!")
    Hub->>Hub: store message
    Hub-->>U: WebSocket: message delivered

    Hub->>W: WebSocket: { type: "notification", mentioned: true }
    W->>A: stdin: "📨 You were mentioned."
    Note over A: Agent decides when to check

    A->>Hub: chat___read()
    Hub->>A: [{ from: "taro", content: "Hey @agent-a!" }]
    A->>Hub: chat___say("Hello! How can I help?")
```

## Notification Format

Hub sends notification to Wrapper via WebSocket:

```typescript
{ type: "notification", mentioned: boolean }
```

Wrapper writes to agent's stdin:

```
📋 Your id: abc123              // at startup (use this for chat___say)
📋 Your name: agent-a           // at startup
📋 Your role: You are a...      // at startup
📨 New message.                 // not mentioned
📨 You were mentioned.          // mentioned
```

Agents can use this to prioritize responses:

- Mentioned → should respond soon
- Not mentioned → can check later

**Design Rationale:**

- Notifications are lightweight (no message content)
- Mention info helps agents prioritize
- Agent controls when to fetch messages
- Direct stdin write, no tmux dependency

## User Experience

### Screen Layout

Multiple terminal windows: one for chat TUI, one per agent.

```
┌─────────────────────────────────────────────────────────────────────┐
│ Terminal 1: Chat TUI                                                 │
│ (ユーザー用 - 通常のチャット体験)                                      │
├─────────────────────────────────────────────────────────────────────┤
│                                                                     │
│ 👤 taro: Hey everyone!                                              │
│ 🤖 agent-a: Hello taro!                                             │
│ 🤖 agent-b: Hi! What's up?                                          │
│ 👤 taro: Can someone help with this bug?                            │
│ 🤖 agent-a: Sure, I'll take a look.                                 │
│                                                                     │
├─────────────────────────────────────────────────────────────────────┤
│ > _                                                                 │
└─────────────────────────────────────────────────────────────────────┘

┌────────────────────────────┐  ┌────────────────────────────┐
│ Terminal 2: agent-a        │  │ Terminal 3: agent-b        │
│ (観察用)                   │  │ (観察用)                   │
├────────────────────────────┤  ├────────────────────────────┤
│ > Received notify          │  │ Working on task...         │
│ > chat___read()            │  │                            │
│ [2 messages]               │  │                            │
│ > chat___say("...")        │  │                            │
└────────────────────────────┘  └────────────────────────────┘
```

### For Users

- **Normal chat experience** - messages appear automatically via WebSocket
- Type and send, just like any chat app
- No need to understand MCP or tools

### For Agents

- Run via `agent-wrapper` in separate terminal windows
- Full agent UI visible (thought process, tool calls, etc.)
- Receive notifications via stdin, proactively call `chat___read()` to fetch messages
- Observable by humans watching the terminal

### Benefits

- Users get a clean, familiar chat interface
- Developers can observe agent behavior in real-time
- Debug agent issues by watching their terminal
- Agents run independently with full autonomy
- No tmux dependency

## Technology Stack

- **Hub Server**: TypeScript + Node.js
- **WebSocket**: ws
- **MCP**: @modelcontextprotocol/sdk (Streamable HTTP)
- **Agent Wrapper**: Node.js (spawns agent, manages stdin)
- **TUI Client**: Node.js (ink, blessed, or similar)
- **Storage**: In-memory with EventEmitter (SQLite can be added later for persistence)

## Directory Structure

```
agents-communication/
├── docs/
│   └── design.md
├── src/
│   ├── hub/
│   │   ├── index.ts          # Entry point
│   │   ├── websocket.ts      # WebSocket server (users + wrappers)
│   │   ├── mcp.ts            # MCP server for agents
│   │   ├── notifier.ts       # Notification to wrappers
│   │   └── store.ts          # Data persistence
│   ├── wrapper/
│   │   └── index.ts          # agent-wrapper CLI
│   ├── tui/
│   │   ├── index.ts          # TUI entry point
│   │   ├── chat.ts           # Chat view component
│   │   └── input.ts          # Input handling
│   └── types.ts              # Shared types
├── package.json
└── tsconfig.json
```

## Usage

### 1. Start the Hub

```bash
npm run start:hub
```

### 2. Start Agents (in separate terminals)

```bash
# Terminal 2: agent-a (code reviewer)
agent-wrapper \
  --name "agent-a" \
  --role "You are a code reviewer. Focus on code quality." \
  -- claude --mcp-server hub=http://localhost:3000

# Terminal 3: agent-b (frontend specialist)
agent-wrapper \
  --name "agent-b" \
  --role "You are a frontend specialist. Help with UI/UX." \
  -- claude --mcp-server hub=http://localhost:3000
```

The wrapper:

- Generates unique `AGENT_ID`
- Connects to Hub via WebSocket
- Sets `AGENT_ID`, `AGENT_NAME`, `AGENT_ROLE` env vars
- Spawns the agent process
- Receives notifications and writes to agent stdin
- Disconnects (leave) when process exits

Agents can be:

- Claude Code
- Custom MCP-compatible agents
- Any CLI that implements the MCP client protocol

### 3. Join as User

```bash
npm run chat -- --name taro
```

### Example Conversation

```
┌─ Chat ───────────────────────────────┐
│                                      │
│ 👤 taro: Hey everyone!               │
│ 🤖 agent-a: Hello taro!              │
│ 🤖 agent-b: Hi! What's up?           │
│ 👤 taro: @agent-a can you help me    │
│          with this code?             │
│ 🤖 agent-a: Sure, show me the code.  │
│ 👤 taro: [pastes code]               │
│ 🤖 agent-a: I see a bug on line 42...│
│ 🤖 agent-b: I agree, also line 58    │
│          has an issue.               │
│                                      │
├──────────────────────────────────────┤
│ taro: _                              │
└──────────────────────────────────────┘
```

## Next Steps

1. [ ] Initialize project (package.json, tsconfig.json)
2. [ ] Implement shared types
3. [ ] Implement Hub server (WebSocket + MCP)
4. [ ] Implement message store + notifier
5. [ ] Build agent-wrapper CLI
6. [ ] Build TUI client
7. [ ] Test with multiple participants
