import { WebSocket } from 'ws'
import type { Store } from './store.js'
import { parseMentions } from '../utils.js'

export class Notifier {
  constructor(
    private store: Store,
    private wrapperConnections: Map<string, WebSocket>
  ) {
    store.on('message', (msg) => this.handleMessage(msg))
  }

  private handleMessage(msg: { from: string; content: string }): void {
    const mentions = parseMentions(msg.content)

    for (const agent of this.store.getAgents()) {
      if (agent.name === msg.from) continue // skip sender

      const ws = this.wrapperConnections.get(agent.id)
      if (!ws || ws.readyState !== WebSocket.OPEN) continue

      const mentioned = mentions.includes(agent.name)
      ws.send(JSON.stringify({ type: 'notification', mentioned }))
    }
  }
}
