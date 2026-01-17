export interface Participant {
  id: string
  type: 'user' | 'agent'
  name: string
  role?: string // agent only
  pending?: boolean // agent only - waiting for /ready approval
}

export interface Message {
  id: string
  from: string // participant name
  content: string
  timestamp: number
}

// WebSocket messages (User ↔ Hub)
export type UserMessage =
  | { type: 'message'; content: string }
  | { type: 'who' }
  | { type: 'approve'; name: string }

export type HubToUserMessage =
  | { type: 'message'; message: Message }
  | { type: 'who'; participants: Participant[] }
  | { type: 'join'; participant: Participant }
  | { type: 'leave'; id: string }
  | { type: 'typing'; name: string; typing: boolean }
  | { type: 'approved'; name: string }
