import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { WebSocket } from 'ws'

export interface WrapperOptions {
  hubUrl: string
  name: string
  role?: string
  command: string
  args?: string[]
  cwd?: string
}

export interface Wrapper {
  id: string
  tmuxSession: string
  close: () => void
  sendNotification: (text: string) => void
}

const MAX_RETRIES = 10
const BASE_BACKOFF_MS = 1000
const MAX_BACKOFF_MS = 30000

function tmuxSessionExists(sessionName: string): boolean {
  const result = spawnSync('tmux', ['has-session', '-t', sessionName], {
    stdio: 'pipe',
  })
  return result.status === 0
}

function createTmuxSession(
  sessionName: string,
  command: string,
  args: string[],
  env: Record<string, string>,
  cwd: string
): void {
  // Build the full command to run in tmux
  const fullCommand = [command, ...args].join(' ')

  // Create new tmux session with the command
  const envArgs: string[] = []
  for (const [key, value] of Object.entries(env)) {
    envArgs.push('-e', `${key}=${value}`)
  }

  const result = spawnSync(
    'tmux',
    [
      'new-session',
      '-d',
      '-s',
      sessionName,
      '-c',
      cwd,
      ...envArgs,
      '-x',
      '200',
      '-y',
      '50',
      fullCommand,
    ],
    { stdio: 'inherit' }
  )

  if (result.status !== 0) {
    throw new Error(`Failed to create tmux session: ${sessionName}`)
  }
}

function attachTmuxSession(sessionName: string): ChildProcess {
  // Attach to the tmux session (this takes over the terminal)
  return spawn('tmux', ['attach-session', '-t', sessionName], {
    stdio: 'inherit',
  })
}

function sendTmuxKeys(sessionName: string, text: string): void {
  // Use -l for literal text (no special key parsing)
  spawnSync('tmux', ['send-keys', '-t', sessionName, '-l', text], {
    stdio: 'pipe',
  })
  // Send Enter separately
  spawnSync('tmux', ['send-keys', '-t', sessionName, 'Enter'], {
    stdio: 'pipe',
  })
}

function killTmuxSession(sessionName: string): void {
  spawnSync('tmux', ['kill-session', '-t', sessionName], { stdio: 'pipe' })
}

function captureTmuxPane(sessionName: string): string {
  const result = spawnSync('tmux', ['capture-pane', '-t', sessionName, '-p'], {
    stdio: 'pipe',
  })
  return result.stdout?.toString() || ''
}

function waitForStableOutput(
  sessionName: string,
  stableMs: number = 1000,
  timeoutMs: number = 30000
): Promise<void> {
  return new Promise((resolve) => {
    const startTime = Date.now()
    let lastOutput = ''
    let lastChangeTime = Date.now()

    const check = () => {
      const output = captureTmuxPane(sessionName)

      if (output !== lastOutput) {
        lastOutput = output
        lastChangeTime = Date.now()
      }

      // Output has been stable for stableMs
      if (Date.now() - lastChangeTime >= stableMs && output.length > 0) {
        resolve()
        return
      }

      // Timeout - proceed anyway
      if (Date.now() - startTime > timeoutMs) {
        resolve()
        return
      }

      setTimeout(check, 200)
    }
    check()
  })
}

export function startWrapper(options: WrapperOptions): Wrapper {
  const {
    hubUrl,
    name,
    role,
    command,
    args = [],
    cwd = process.env.INIT_CWD || process.cwd(),
  } = options

  const id = randomUUID()
  const tmuxSession = `agent-${name}-${id.slice(0, 8)}`

  // Check if tmux is available
  const tmuxCheck = spawnSync('which', ['tmux'], { stdio: 'pipe' })
  if (tmuxCheck.status !== 0) {
    throw new Error('tmux is not installed or not in PATH')
  }

  // Build WebSocket URL
  const wsUrl = new URL('/wrapper', hubUrl.replace(/^http/, 'ws'))
  wsUrl.searchParams.set('id', id)
  wsUrl.searchParams.set('name', name)
  if (role) {
    wsUrl.searchParams.set('role', role)
  }

  // Environment variables for the agent
  const agentEnv = {
    AGENT_ID: id,
    AGENT_NAME: name,
    AGENT_ROLE: role || '',
  }

  // Create tmux session with the agent command
  createTmuxSession(
    tmuxSession,
    command,
    args,
    {
      ...process.env,
      ...agentEnv,
    } as Record<string, string>,
    cwd
  )

  // Send initial identity info after agent is ready (wait for 2s of stable output)
  waitForStableOutput(tmuxSession, 2000).then(() => {
    const identityMsg = role
      ? `📋 Your id: ${id}, name: ${name}, role: ${role}`
      : `📋 Your id: ${id}, name: ${name}`
    sendTmuxKeys(tmuxSession, identityMsg)
  })

  // Notification sender
  const sendNotification = (text: string) => {
    sendTmuxKeys(tmuxSession, text)
  }

  // Connection state
  let ws: WebSocket | null = null
  let heartbeat: ReturnType<typeof setInterval> | null = null
  let retryCount = 0
  let reconnectTimeout: ReturnType<typeof setTimeout> | null = null
  let closed = false

  function connect() {
    if (closed) return

    ws = new WebSocket(wsUrl.toString())

    ws.on('open', () => {
      retryCount = 0

      // Start heartbeat
      heartbeat = setInterval(() => {
        if (ws?.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'ping' }))
        }
      }, 30000)
    })

    ws.on('message', (data) => {
      try {
        const msg = JSON.parse(data.toString())
        if (msg.type === 'notification') {
          const text = msg.mentioned
            ? '📨 You were mentioned.'
            : '📨 New message.'
          sendNotification(text)
        }
      } catch {
        // Ignore invalid messages
      }
    })

    ws.on('close', () => {
      if (heartbeat) {
        clearInterval(heartbeat)
        heartbeat = null
      }

      if (closed) return

      // Attempt reconnection
      retryCount++
      if (retryCount <= MAX_RETRIES) {
        const backoff = Math.min(
          BASE_BACKOFF_MS * Math.pow(2, retryCount - 1),
          MAX_BACKOFF_MS
        )
        console.error(
          `Connection lost. Reconnecting in ${backoff}ms (attempt ${retryCount}/${MAX_RETRIES})...`
        )
        reconnectTimeout = setTimeout(connect, backoff)
      } else {
        console.error(`Max retries (${MAX_RETRIES}) exceeded. Shutting down.`)
        killTmuxSession(tmuxSession)
      }
    })

    ws.on('error', (err) => {
      console.error(`WebSocket error: ${err.message}`)
    })
  }

  // Initial connection
  connect()

  // Poll to check if tmux session still exists
  const sessionCheck = setInterval(() => {
    if (!tmuxSessionExists(tmuxSession)) {
      closed = true
      clearInterval(sessionCheck)
      if (reconnectTimeout) {
        clearTimeout(reconnectTimeout)
      }
      if (heartbeat) {
        clearInterval(heartbeat)
      }
      ws?.close()
      console.log('Tmux session ended.')
      process.exit(0)
    }
  }, 2000)

  const close = () => {
    closed = true
    clearInterval(sessionCheck)
    if (reconnectTimeout) {
      clearTimeout(reconnectTimeout)
    }
    if (heartbeat) {
      clearInterval(heartbeat)
    }
    killTmuxSession(tmuxSession)
    ws?.close()
  }

  return { id, tmuxSession, close, sendNotification }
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
  let cwd: string | undefined
  let commandIndex = -1

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--name' && args[i + 1]) {
      name = args[++i]
    } else if (args[i] === '--role' && args[i + 1]) {
      role = args[++i]
    } else if (args[i] === '--hub' && args[i + 1]) {
      hubUrl = args[++i]
    } else if (args[i] === '--cwd' && args[i + 1]) {
      cwd = args[++i]
    } else if (args[i] === '--') {
      commandIndex = i + 1
      break
    }
  }

  if (!name) {
    console.error(
      'Usage: pnpm wrapper --name <name> [--role <role>] [--hub <url>] [--cwd <dir>] -- <command> [args...]'
    )
    process.exit(1)
  }

  if (commandIndex === -1 || !args[commandIndex]) {
    console.error(
      'Usage: pnpm wrapper --name <name> [--role <role>] [--hub <url>] [--cwd <dir>] -- <command> [args...]'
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
  if (cwd) {
    console.log(`  Cwd: ${cwd}`)
  }

  const wrapper = startWrapper({
    hubUrl,
    name,
    role,
    command,
    args: commandArgs,
    cwd,
  })

  console.log(`  ID: ${wrapper.id}`)
  console.log(`  Tmux session: ${wrapper.tmuxSession}`)
  console.log('\nAttaching to tmux session...')

  const tmuxChild = attachTmuxSession(wrapper.tmuxSession)

  const shutdown = () => {
    console.log('\nShutting down...')
    wrapper.close()
    process.exit(0)
  }

  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)

  tmuxChild.on('exit', () => {
    wrapper.close()
    process.exit(0)
  })
}
