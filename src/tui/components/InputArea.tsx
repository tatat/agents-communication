import { useState, useCallback } from 'react'
import { Box, Text, useInput, useApp } from 'ink'
import TextInput from 'ink-text-input'

interface InputAreaProps {
  name: string
  onSubmit: (text: string) => void
  onCommand: (cmd: string) => void
}

export function InputArea({ name, onSubmit, onCommand }: InputAreaProps) {
  const [value, setValue] = useState('')
  const { exit } = useApp()

  const handleSubmit = useCallback(
    (text: string) => {
      const trimmed = text.trim()
      if (!trimmed) return

      setValue('')

      if (trimmed.startsWith('/')) {
        const fullCmd = trimmed.slice(1) // Remove leading '/'
        const cmd = fullCmd.split(/\s+/)[0].toLowerCase()
        if (cmd === 'quit' || cmd === 'q' || cmd === 'exit') {
          exit()
          return
        }
        onCommand(fullCmd) // Pass full command with arguments
      } else {
        onSubmit(trimmed)
      }
    },
    [onSubmit, onCommand, exit]
  )

  useInput((input, key) => {
    if (key.ctrl && input === 'c') {
      exit()
    }
  })

  return (
    <Box borderStyle="single" paddingX={1}>
      <Text color="cyan" bold>
        {name}&gt;{' '}
      </Text>
      <TextInput value={value} onChange={setValue} onSubmit={handleSubmit} />
    </Box>
  )
}
