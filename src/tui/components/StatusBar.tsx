import { Box, Text } from 'ink'
import type { ConnectionStatus } from '../hooks/useChatClient.js'

interface StatusBarProps {
  name: string
  status: ConnectionStatus
  participantCount: number
}

export function StatusBar({ name, status, participantCount }: StatusBarProps) {
  const statusColor =
    status === 'connected' ? 'green' : status === 'connecting' ? 'yellow' : 'red'

  const statusText =
    status === 'connected' ? 'Connected' : status === 'connecting' ? 'Connecting...' : 'Disconnected'

  return (
    <Box borderStyle="single" paddingX={1} justifyContent="space-between">
      <Text>
        <Text color="cyan" bold>
          {name}
        </Text>
      </Text>
      <Text>
        <Text color={statusColor}>{statusText}</Text>
        <Text dimColor> | </Text>
        <Text>{participantCount} online</Text>
      </Text>
    </Box>
  )
}
