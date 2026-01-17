import { render } from 'ink'
import { App } from './App.js'

function parseArgs(args: string[]): { hubUrl: string; name: string } {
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

  return { hubUrl, name }
}

async function main() {
  const { hubUrl, name } = parseArgs(process.argv.slice(2))

  if (!name) {
    console.error('Usage: tui <name> [--hub-url <url>]')
    console.error('   or: tui --name <name> [--hub-url <url>]')
    process.exit(1)
  }

  const { waitUntilExit } = render(<App hubUrl={hubUrl} name={name} />)
  await waitUntilExit()
}

main()
