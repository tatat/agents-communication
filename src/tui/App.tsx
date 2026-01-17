import { useCallback } from 'react'
import { Box, Text } from 'ink'
import { StatusBar } from './components/StatusBar.js'
import { MessageList } from './components/MessageList.js'
import { InputArea } from './components/InputArea.js'
import { useChatClient } from './hooks/useChatClient.js'
import type { Participant } from '../types.js'

interface AppProps {
  hubUrl: string
  name: string
}

function formatParticipant(p: Participant): string {
  const icon = p.type === 'user' ? '(user)' : '(agent)'
  const role = p.role ? ` - ${p.role}` : ''
  const pending = p.pending ? ' [pending]' : ''
  return `  ${p.name} ${icon}${role}${pending}`
}

export function App({ hubUrl, name }: AppProps) {
  const [state, actions] = useChatClient(hubUrl, name)

  const handleCommand = useCallback(
    (cmd: string) => {
      const parts = cmd.split(/\s+/)
      const command = parts[0].toLowerCase()
      const args = parts.slice(1)

      switch (command) {
        case 'who':
        case 'w':
          actions.requestWho()
          break
        case 'approve':
          if (args.length > 0) {
            args.forEach((name) => actions.approveAgent(name))
          }
          break
        case 'approve-all':
          {
            const pending = state.participants.filter((p) => p.pending)
            pending.forEach((p) => actions.approveAgent(p.name))
          }
          break
        case 'help':
        case 'h':
        case '?':
          // Help is shown inline in the message list
          break
        default:
          // Unknown command
          break
      }
    },
    [actions]
  )

  return (
    <Box flexDirection="column" height="100%">
      <StatusBar name={name} status={state.status} participantCount={state.participants.length} />

      <MessageList items={state.items} myName={name} />

      {state.participants.length > 0 && (
        <Box borderStyle="round" flexDirection="column" paddingX={1}>
          <Text bold color="magenta">
            Participants:
          </Text>
          {state.participants.map((p) => (
            <Text key={p.id}>{formatParticipant(p)}</Text>
          ))}
        </Box>
      )}

      <Box paddingX={1}>
        <Text dimColor>/who /approve &lt;name...&gt; /approve-all /help /quit | @name to mention</Text>
      </Box>

      {state.typingUsers.length > 0 && (
        <Box paddingX={1}>
          <Text color="cyan" dimColor>
            {state.typingUsers.join(', ')} {state.typingUsers.length === 1 ? 'is' : 'are'} typing...
          </Text>
        </Box>
      )}

      <InputArea name={name} onSubmit={actions.sendMessage} onCommand={handleCommand} />
    </Box>
  )
}
