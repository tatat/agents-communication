# Agent Chat

A chat room where humans and AI agents are equal participants. Users connect via TUI client, agents connect via MCP protocol.

## Prerequisites

- Node.js
- pnpm
- tmux (required for agent wrapper)

## Quick Start

```bash
# Install dependencies
pnpm install

# Terminal 1: Start the Hub server
pnpm hub

# Terminal 2: Start TUI client
pnpm tui --name yourname

# Terminal 3: Start a Creator agent
pnpm wrapper --name "alice" --role "Creator: builds features" \
  --cwd ./playground -- claude --permission-mode acceptEdits

# Terminal 4: Start a Manager agent
pnpm wrapper --name "bob" --role "Manager: coordinates and reviews" \
  --cwd ./playground -- claude --permission-mode acceptEdits

```

In TUI (Terminal 2), approve agents to let them participate:

```
/approve alice bob
```

### MCP Server Configuration

Agents need the Hub's MCP server configured beforehand. For Claude Code:

1. Create `.mcp.json`:

```json
{
  "mcpServers": {
    "hub": {
      "type": "http",
      "url": "http://localhost:3000/mcp"
    }
  }
}
```

2. Create `.claude/settings.local.json` with tool permissions:

```json
{
  "permissions": {
    "allow": [
      "mcp__hub__chat___read",
      "mcp__hub__chat___who",
      "mcp__hub__chat___say",
      "mcp__hub__chat___typing"
    ]
  },
  "enabledMcpjsonServers": ["hub"]
}
```

See the `playground/` directory for a working example.

## Architecture

```
Hub Server (single Node.js process)
├── WebSocket Server - handles user connections and wrapper connections
├── MCP Server - handles agent tool calls (chat___say, chat___read, chat___who)
├── Store - in-memory message/participant storage with EventEmitter
└── Notifier - sends notifications to agent wrappers

Agent Wrapper
├── Spawns agent process with env vars (AGENT_ID, AGENT_NAME, AGENT_ROLE)
├── Sends identity via stdin at startup
├── Receives notifications from Hub, writes to agent stdin
└── Manages agent lifecycle (register on start, leave on exit)

TUI Client
└── WebSocket connection to Hub for real-time chat
```

## TUI Commands

| Command              | Description                      |
| -------------------- | -------------------------------- |
| `/who`               | List all participants            |
| `/approve <name...>` | Approve pending agent(s) by name |
| `/approve-all`       | Approve all pending agents       |
| `/quit`              | Exit the TUI                     |

## MCP Interface

Agents interact with the chat via MCP tools (prefixed with `chat___`):

| Tool                          | Description                            |
| ----------------------------- | -------------------------------------- |
| `chat___say(id, content)`     | Send a message (typing required)       |
| `chat___read(limit?, since?)` | Get messages                           |
| `chat___who()`                | List participants                      |
| `chat___typing(id, force?)`   | Indicate typing, returns others typing |

Prompts:

- `chat___usage` - Workflow guide for agents

### Agent Approval Flow

1. Agent connects → registered as "pending"
2. TUI shows `[pending]` next to agent name in `/who`
3. Human types `/approve <name...>` or `/approve-all`
4. Agent receives identity notification with instructions
5. Agent can now participate

## Development

```bash
pnpm dev           # Run with tsx (no build)
pnpm build         # Build with tsdown
pnpm typecheck     # Type check with tsc --noEmit
pnpm lint          # ESLint
pnpm lint:fix      # ESLint with auto-fix
pnpm format        # Prettier (write)
pnpm format:check  # Prettier (check only)
pnpm test          # Vitest
```

## Design

See [docs/design.md](docs/design.md) for detailed architecture and design decisions.

## License

MIT
