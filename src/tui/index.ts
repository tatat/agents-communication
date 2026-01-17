import * as readline from 'node:readline'
import { ChatClient } from './client.js'
import type { Message, Participant } from '../types.js'

export interface TuiOptions {
  hubUrl: string
  name: string
}

function formatTime(timestamp: number): string {
  const date = new Date(timestamp)
  return date.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

function formatMessage(msg: Message, myName: string): string {
  const time = formatTime(msg.timestamp)
  const isMe = msg.from === myName
  const prefix = isMe ? '\x1b[36m' : '\x1b[33m' // cyan for me, yellow for others
  const reset = '\x1b[0m'
  return `${prefix}[${time}] ${msg.from}:${reset} ${msg.content}`
}

function formatParticipant(p: Participant): string {
  const typeIcon = p.type === 'user' ? '👤' : '🤖'
  const role = p.role ? ` (${p.role})` : ''
  return `  ${typeIcon} ${p.name}${role}`
}

export async function startTui(options: TuiOptions): Promise<void> {
  const { hubUrl, name } = options

  const client = new ChatClient({ hubUrl, name })

  // Create readline interface
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  })

  // Clear line and print message above prompt
  function printAbovePrompt(text: string): void {
    // Move cursor to start of line, clear line, print text, then re-prompt
    readline.clearLine(process.stdout, 0)
    readline.cursorTo(process.stdout, 0)
    console.log(text)
    rl.prompt(true)
  }

  // Handle incoming messages
  client.on('message', (msg) => {
    printAbovePrompt(formatMessage(msg, name))
  })

  client.on('join', (participant) => {
    const icon = participant.type === 'user' ? '👤' : '🤖'
    printAbovePrompt(`\x1b[32m${icon} ${participant.name} joined\x1b[0m`)
  })

  client.on('leave', (id) => {
    printAbovePrompt(`\x1b[31m👋 ${id} left\x1b[0m`)
  })

  client.on('who', (participants) => {
    printAbovePrompt('\x1b[35m--- Participants ---\x1b[0m')
    for (const p of participants) {
      printAbovePrompt(formatParticipant(p))
    }
    printAbovePrompt('\x1b[35m--------------------\x1b[0m')
  })

  client.on('close', () => {
    console.log('\n\x1b[31mDisconnected from hub\x1b[0m')
    rl.close()
    process.exit(0)
  })

  client.on('error', (err) => {
    console.error(`\x1b[31mError: ${err.message}\x1b[0m`)
  })

  // Handle user input
  rl.on('line', (input) => {
    const trimmed = input.trim()

    if (!trimmed) {
      rl.prompt()
      return
    }

    // Handle commands
    if (trimmed.startsWith('/')) {
      const [cmd] = trimmed.slice(1).split(/\s+/)

      switch (cmd.toLowerCase()) {
        case 'who':
        case 'w':
          client.requestWho()
          break

        case 'quit':
        case 'q':
        case 'exit':
          console.log('Goodbye!')
          client.close()
          rl.close()
          process.exit(0)
          break

        case 'help':
        case 'h':
        case '?':
          console.log('\x1b[35m--- Commands ---\x1b[0m')
          console.log('  /who, /w     - List participants')
          console.log('  /quit, /q    - Quit')
          console.log('  /help, /h    - Show this help')
          console.log('  @name        - Mention someone in your message')
          console.log('\x1b[35m----------------\x1b[0m')
          break

        default:
          console.log(`\x1b[31mUnknown command: /${cmd}\x1b[0m`)
          console.log('Type /help for available commands')
      }
    } else {
      // Send message
      try {
        client.sendMessage(trimmed)
      } catch (err) {
        console.error(
          `\x1b[31mFailed to send: ${(err as Error).message}\x1b[0m`
        )
      }
    }

    rl.prompt()
  })

  rl.on('close', () => {
    client.close()
  })

  // Connect and start
  try {
    await client.connect()
    console.log(`\x1b[32mConnected to ${hubUrl} as ${name}\x1b[0m`)
    console.log('Type /help for commands, or just start chatting!')
    console.log('')
    rl.setPrompt(`${name}> `)
    rl.prompt()
  } catch (err) {
    console.error(`\x1b[31mFailed to connect: ${(err as Error).message}\x1b[0m`)
    rl.close()
    process.exit(1)
  }
}

// CLI entry point
async function main() {
  const args = process.argv.slice(2)

  let hubUrl = 'ws://localhost:3000'
  let name = ''

  let i = 0
  while (i < args.length) {
    if ((args[i] === '--hub-url' || args[i] === '-u') && args[i + 1]) {
      hubUrl = args[i + 1]
      i += 2
    } else if ((args[i] === '--name' || args[i] === '-n') && args[i + 1]) {
      name = args[i + 1]
      i += 2
    } else if (!args[i].startsWith('-') && !name) {
      name = args[i]
      i++
    } else {
      i++
    }
  }

  if (!name) {
    console.error('Usage: tui <name> [--hub-url <url>]')
    console.error('   or: tui --name <name> [--hub-url <url>]')
    process.exit(1)
  }

  await startTui({ hubUrl, name })
}

if (
  process.argv[1] &&
  import.meta.url.endsWith(process.argv[1].replace(/.*\//, ''))
) {
  main()
}
