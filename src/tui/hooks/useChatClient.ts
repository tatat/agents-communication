import { useState, useEffect, useCallback, useRef } from 'react'
import { ChatClient } from '../client.js'
import type { Message, Participant } from '../../types.js'

export type ConnectionStatus = 'connecting' | 'connected' | 'disconnected'

export interface SystemEvent {
  id: string
  type: 'join' | 'leave' | 'error' | 'info'
  content: string
  timestamp: number
}

export type DisplayItem =
  | (Message & { kind: 'message' })
  | (SystemEvent & { kind: 'system' })

export interface ChatState {
  status: ConnectionStatus
  items: DisplayItem[]
  participants: Participant[]
  typingUsers: string[]
}

export interface ChatActions {
  sendMessage: (content: string) => void
  requestWho: () => void
  approveAgent: (name: string) => void
  disconnect: () => void
}

export function useChatClient(
  hubUrl: string,
  name: string
): [ChatState, ChatActions] {
  const [status, setStatus] = useState<ConnectionStatus>('connecting')
  const [items, setItems] = useState<DisplayItem[]>([])
  const [participants, setParticipants] = useState<Participant[]>([])
  const [typingUsers, setTypingUsers] = useState<string[]>([])
  const clientRef = useRef<ChatClient | null>(null)

  const addSystemEvent = useCallback(
    (type: SystemEvent['type'], content: string) => {
      const event: DisplayItem = {
        kind: 'system',
        id: `sys-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        type,
        content,
        timestamp: Date.now(),
      }
      setItems((prev) => [...prev, event])
    },
    []
  )

  useEffect(() => {
    const client = new ChatClient({ hubUrl, name })
    clientRef.current = client

    client.on('message', (msg) => {
      setItems((prev) => [...prev, { ...msg, kind: 'message' }])
    })

    client.on('join', (participant) => {
      setParticipants((prev) => [...prev, participant])
      const icon = participant.type === 'user' ? '(user)' : '(agent)'
      addSystemEvent('join', `${participant.name} ${icon} joined`)
    })

    client.on('leave', (id) => {
      setParticipants((prev) => {
        const leaving = prev.find((p) => p.id === id)
        if (leaving) {
          addSystemEvent('leave', `${leaving.name} left`)
        }
        return prev.filter((p) => p.id !== id)
      })
    })

    client.on('who', (list) => {
      setParticipants(list)
    })

    client.on('typing', (typingName, isTyping) => {
      setTypingUsers((prev) => {
        if (isTyping) {
          return prev.includes(typingName) ? prev : [...prev, typingName]
        } else {
          return prev.filter((n) => n !== typingName)
        }
      })
    })

    client.on('approved', (approvedName) => {
      setParticipants((prev) =>
        prev.map((p) =>
          p.name === approvedName ? { ...p, pending: false } : p
        )
      )
    })

    client.on('close', () => {
      setStatus('disconnected')
      addSystemEvent('info', 'Disconnected from hub')
    })

    client.on('error', (err) => {
      addSystemEvent('error', err.message)
    })

    client
      .connect()
      .then(() => {
        setStatus('connected')
        addSystemEvent('info', `Connected as ${name}`)
      })
      .catch((err) => {
        setStatus('disconnected')
        addSystemEvent('error', `Connection failed: ${err.message}`)
      })

    return () => {
      client.close()
    }
  }, [hubUrl, name, addSystemEvent])

  const sendMessage = useCallback((content: string) => {
    clientRef.current?.sendMessage(content)
  }, [])

  const requestWho = useCallback(() => {
    clientRef.current?.requestWho()
  }, [])

  const approveAgent = useCallback((agentName: string) => {
    clientRef.current?.approveAgent(agentName)
  }, [])

  const disconnect = useCallback(() => {
    clientRef.current?.close()
  }, [])

  return [
    { status, items, participants, typingUsers },
    { sendMessage, requestWho, approveAgent, disconnect },
  ]
}
