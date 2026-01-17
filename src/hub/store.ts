import { EventEmitter } from 'node:events'
import { randomUUID } from 'node:crypto'
import type { Message, Participant } from '../types.js'

export interface TypingInfo {
  id: string
  name: string
  startedAt: number
}

export interface StoreEvents {
  message: [message: Message]
  join: [participant: Participant]
  leave: [id: string]
  typing: [info: TypingInfo | null, name: string]
  ready: [participant: Participant]
}

export class Store extends EventEmitter<StoreEvents> {
  private messages: Message[] = []
  private participants: Map<string, Participant> = new Map()
  private typing: Map<string, TypingInfo> = new Map()

  addMessage(from: string, content: string): Message {
    const message: Message = {
      id: randomUUID(),
      from,
      content,
      timestamp: Date.now(),
    }
    this.messages.push(message)
    // Clear typing when message is sent
    this.clearTyping(from)
    this.emit('message', message)
    return message
  }

  addParticipant(participant: Participant): void {
    this.participants.set(participant.id, participant)
    this.emit('join', participant)
  }

  removeParticipant(id: string): void {
    if (this.participants.delete(id)) {
      this.emit('leave', id)
    }
  }

  getMessages(limit = 20, since?: number): Message[] {
    let msgs = this.messages
    if (since !== undefined) {
      msgs = msgs.filter((m) => m.timestamp > since)
    }
    return msgs.slice(-limit)
  }

  getParticipants(): Participant[] {
    return Array.from(this.participants.values())
  }

  getParticipantById(id: string): Participant | undefined {
    return this.participants.get(id)
  }

  getAgents(): Participant[] {
    return this.getParticipants().filter((p) => p.type === 'agent')
  }

  getPendingAgents(): Participant[] {
    return this.getAgents().filter((p) => p.pending)
  }

  getAgentByName(name: string): Participant | undefined {
    return this.getAgents().find((p) => p.name === name)
  }

  getParticipantByName(name: string): Participant | undefined {
    return this.getParticipants().find((p) => p.name === name)
  }

  isNameTaken(name: string): boolean {
    return this.getParticipantByName(name) !== undefined
  }

  markReady(name: string): Participant | undefined {
    const agent = this.getAgentByName(name)
    if (agent && agent.pending) {
      agent.pending = false
      this.emit('ready', agent)
      return agent
    }
    return undefined
  }

  setTyping(id: string, name: string): TypingInfo[] {
    const info: TypingInfo = { id, name, startedAt: Date.now() }
    this.typing.set(name, info)
    this.emit('typing', info, name)
    // Return others who are currently typing
    return this.getTyping().filter((t) => t.name !== name)
  }

  clearTyping(name: string): void {
    if (this.typing.delete(name)) {
      this.emit('typing', null, name)
    }
  }

  getTyping(): TypingInfo[] {
    // Clean up stale typing (older than 30 seconds)
    const now = Date.now()
    for (const [name, info] of this.typing) {
      if (now - info.startedAt > 30000) {
        this.typing.delete(name)
      }
    }
    return Array.from(this.typing.values())
  }
}
