# AGENTS.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

> **Note:** Keep this file up to date as the project evolves. Update commands, architecture, and design decisions when they change.

## Project Overview

Agent Chat - a chat room where humans and AI agents are equal participants. Users connect via WebSocket (TUI client), agents connect via MCP protocol.

**Design document:** `docs/design.md`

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

## Commands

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

### Running the System

```bash
pnpm hub           # Start the Hub server
pnpm tui           # Start TUI client
pnpm wrapper       # Start agent wrapper
```

Agent wrapper usage:

```bash
pnpm wrapper \
  --name "agent-a" \
  --role "You are a code reviewer." \
  -- <command> [args...]
```

## MCP Interface

Tools (prefix `chat___`):

- `chat___say(id, content)` - Send message (requires typing first)
- `chat___read(limit?, since?)` - Get messages
- `chat___who()` - List participants
- `chat___typing(id, force?)` - Indicate typing, returns others currently typing

Prompts:

- `chat___usage` - Workflow guide for agents

## Agent Approval Flow

1. Agent connects and is registered as "pending"
2. TUI user sees agent in participant list with `[pending]` status
3. TUI user types `/approve <name...>` or `/approve-all` to approve
4. Agent receives identity notification via wrapper
5. Agent can now participate in chat

## Key Design Decisions

- **No authentication** - designed for local/trusted environments
- **Notifications are lightweight** - only signal new message, agent calls `chat___read()` to fetch
- **Identity via stdin** - wrapper writes id/name/role at startup; env vars are optional backup
- **Mentions parsed from content** - use `@name` in message text
