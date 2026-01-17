import { Box, Text } from 'ink'
import type { DisplayItem } from '../hooks/useChatClient.js'

interface MessageListProps {
  items: DisplayItem[]
  myName: string
}

interface ContentPart {
  text: string
  isMention: boolean
  isMyMention: boolean
}

function parseContent(content: string, myName: string): ContentPart[] {
  const parts: ContentPart[] = []
  const regex = /@([\w-]+)/g
  let lastIndex = 0
  let match

  while ((match = regex.exec(content)) !== null) {
    // Add text before the mention
    if (match.index > lastIndex) {
      parts.push({
        text: content.slice(lastIndex, match.index),
        isMention: false,
        isMyMention: false,
      })
    }
    // Add the mention
    const mentionName = match[1]
    parts.push({
      text: match[0],
      isMention: true,
      isMyMention: mentionName === myName,
    })
    lastIndex = regex.lastIndex
  }

  // Add remaining text
  if (lastIndex < content.length) {
    parts.push({
      text: content.slice(lastIndex),
      isMention: false,
      isMyMention: false,
    })
  }

  return parts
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
  const parts = parseContent(item.content, myName)
  const hasMention = parts.some((p) => p.isMyMention)

  return (
    <Text>
      <Text dimColor>[{time}]</Text>{' '}
      <Text color={isMe ? 'cyan' : 'yellow'} bold>
        {item.from}:
      </Text>{' '}
      {parts.map((part, i) =>
        part.isMyMention ? (
          <Text key={i} backgroundColor="yellow" color="black" bold>
            {part.text}
          </Text>
        ) : part.isMention ? (
          <Text key={i} color="magenta" bold>
            {part.text}
          </Text>
        ) : (
          <Text key={i}>{part.text}</Text>
        )
      )}
      {hasMention && <Text color="yellow"> ←</Text>}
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
