import { WebSocket } from 'ws'
import { EventEmitter } from 'node:events'
import type {
  UserMessage,
  HubToUserMessage,
  Message,
  Participant,
} from '../types.js'

export interface ChatClientOptions {
  hubUrl: string
  name: string
}

interface ChatClientEvents {
  message: [message: Message]
  join: [participant: Participant]
  leave: [id: string]
  who: [participants: Participant[]]
  typing: [name: string, typing: boolean]
  approved: [name: string]
  open: []
  close: []
  error: [error: Error]
}

export class ChatClient extends EventEmitter<ChatClientEvents> {
  private ws: WebSocket | null = null
  private readonly options: ChatClientOptions

  constructor(options: ChatClientOptions) {
    super()
    this.options = options
  }

  get name(): string {
    return this.options.name
  }

  async connect(): Promise<void> {
    const { hubUrl, name } = this.options
    const url = `${hubUrl}/chat?name=${encodeURIComponent(name)}`

    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(url)

      this.ws.once('open', () => {
        this.emit('open')
        resolve()
      })

      this.ws.once('error', (err) => {
        reject(err)
      })

      this.ws.on('message', (data) => {
        try {
          const msg = JSON.parse(data.toString()) as HubToUserMessage
          this.handleMessage(msg)
        } catch {
          // Ignore invalid messages
        }
      })

      this.ws.on('close', () => {
        this.emit('close')
      })

      this.ws.on('error', (err) => {
        this.emit('error', err)
      })
    })
  }

  close(): void {
    this.ws?.close()
    this.ws = null
  }

  private handleMessage(msg: HubToUserMessage): void {
    switch (msg.type) {
      case 'message':
        this.emit('message', msg.message)
        break
      case 'join':
        this.emit('join', msg.participant)
        break
      case 'leave':
        this.emit('leave', msg.id)
        break
      case 'who':
        this.emit('who', msg.participants)
        break
      case 'typing':
        this.emit('typing', msg.name, msg.typing)
        break
      case 'approved':
        this.emit('approved', msg.name)
        break
    }
  }

  private send(msg: UserMessage): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      throw new Error('Not connected')
    }
    this.ws.send(JSON.stringify(msg))
  }

  sendMessage(content: string): void {
    this.send({ type: 'message', content })
  }

  requestWho(): void {
    this.send({ type: 'who' })
  }

  approveAgent(name: string): void {
    this.send({ type: 'approve', name })
  }
}
