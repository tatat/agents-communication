import { Box, Text } from 'ink'
import type { DisplayItem } from '../hooks/useChatClient.js'

interface MessageListProps {
  items: DisplayItem[]
  myName: string
}

function formatTime(timestamp: number): string {
  const date = new Date(timestamp)
  return date.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

function MessageItem({ item, myName }: { item: DisplayItem; myName: string }) {
  const time = formatTime(item.timestamp)

  if (item.kind === 'system') {
    const color =
      item.type === 'join'
        ? 'green'
        : item.type === 'leave'
          ? 'red'
          : item.type === 'error'
            ? 'red'
            : 'gray'

    return (
      <Text>
        <Text dimColor>[{time}]</Text> <Text color={color}>{item.content}</Text>
      </Text>
    )
  }

  const isMe = item.from === myName

  return (
    <Text>
      <Text dimColor>[{time}]</Text>{' '}
      <Text color={isMe ? 'cyan' : 'yellow'} bold>
        {item.from}:
      </Text>{' '}
      <Text>{item.content}</Text>
    </Text>
  )
}

export function MessageList({ items, myName }: MessageListProps) {
  return (
    <Box flexDirection="column" flexGrow={1} paddingX={1}>
      {items.map((item) => (
        <MessageItem key={item.id} item={item} myName={myName} />
      ))}
    </Box>
  )
}
