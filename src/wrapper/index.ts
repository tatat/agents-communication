import { spawn, type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { WebSocket } from 'ws'

export interface WrapperOptions {
  hubUrl: string
  name: string
  role?: string
  command: string
  args?: string[]
}

export interface Wrapper {
  id: string
  child: ChildProcess
  close: () => void
}

export function startWrapper(options: WrapperOptions): Wrapper {
  const { hubUrl, name, role, command, args = [] } = options

  const id = randomUUID()

  // Connect to Hub WebSocket
  const wsUrl = new URL('/wrapper', hubUrl.replace(/^http/, 'ws'))
  wsUrl.searchParams.set('id', id)
  wsUrl.searchParams.set('name', name)
  if (role) {
    wsUrl.searchParams.set('role', role)
  }

  const ws = new WebSocket(wsUrl.toString())

  // Spawn agent with env vars
  const child = spawn(command, args, {
    env: {
      ...process.env,
      AGENT_ID: id,
      AGENT_NAME: name,
      AGENT_ROLE: role || '',
    },
    stdio: ['pipe', 'inherit', 'inherit'],
  })

  ws.on('open', () => {
    // Send identity info at startup
    child.stdin?.write(`📋 Your id: ${id}\n`)
    child.stdin?.write(`📋 Your name: ${name}\n`)
    if (role) {
      child.stdin?.write(`📋 Your role: ${role}\n`)
    }
  })

  // Receive notifications from Hub, write to agent stdin
  ws.on('message', (data) => {
    try {
      const msg = JSON.parse(data.toString())
      if (msg.type === 'notification') {
        const text = msg.mentioned
          ? '📨 You were mentioned.'
          : '📨 New message.'
        child.stdin?.write(text + '\n')
      }
    } catch {
      // Ignore invalid messages
    }
  })

  // On process exit
  child.on('exit', () => {
    ws.close()
  })

  // Heartbeat
  const heartbeat = setInterval(() => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'ping' }))
    }
  }, 30000)

  ws.on('close', () => {
    clearInterval(heartbeat)
  })

  const close = () => {
    clearInterval(heartbeat)
    child.kill()
    ws.close()
  }

  return { id, child, close }
}

// CLI entry point
if (
  process.argv[1] &&
  import.meta.url.endsWith(process.argv[1].replace(/.*\//, ''))
) {
  const args = process.argv.slice(2)

  // Parse arguments
  let name: string | undefined
  let role: string | undefined
  let hubUrl = 'http://localhost:3000'
  let commandIndex = -1

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--name' && args[i + 1]) {
      name = args[++i]
    } else if (args[i] === '--role' && args[i + 1]) {
      role = args[++i]
    } else if (args[i] === '--hub' && args[i + 1]) {
      hubUrl = args[++i]
    } else if (args[i] === '--') {
      commandIndex = i + 1
      break
    }
  }

  if (!name) {
    console.error(
      'Usage: agent-wrapper --name <name> [--role <role>] [--hub <url>] -- <command> [args...]'
    )
    process.exit(1)
  }

  if (commandIndex === -1 || !args[commandIndex]) {
    console.error(
      'Usage: agent-wrapper --name <name> [--role <role>] [--hub <url>] -- <command> [args...]'
    )
    process.exit(1)
  }

  const command = args[commandIndex]
  const commandArgs = args.slice(commandIndex + 1)

  console.log(`Starting agent wrapper: ${name}`)
  console.log(`  Hub: ${hubUrl}`)
  console.log(`  Command: ${command} ${commandArgs.join(' ')}`)
  if (role) {
    console.log(`  Role: ${role}`)
  }

  const wrapper = startWrapper({
    hubUrl,
    name,
    role,
    command,
    args: commandArgs,
  })

  console.log(`  ID: ${wrapper.id}`)

  const shutdown = () => {
    console.log('\nShutting down...')
    wrapper.close()
    process.exit(0)
  }

  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)

  wrapper.child.on('exit', (code) => {
    console.log(`Agent exited with code ${code}`)
    process.exit(code || 0)
  })
}
