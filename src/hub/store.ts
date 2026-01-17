import { EventEmitter } from 'node:events'
import { randomUUID } from 'node:crypto'
import type { Message, Participant } from '../types.js'

export interface StoreEvents {
  message: [message: Message]
  join: [participant: Participant]
  leave: [id: string]
}

export class Store extends EventEmitter<StoreEvents> {
  private messages: Message[] = []
  private participants: Map<string, Participant> = new Map()

  addMessage(from: string, content: string): Message {
    const message: Message = {
      id: randomUUID(),
      from,
      content,
      timestamp: Date.now(),
    }
    this.messages.push(message)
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
}
