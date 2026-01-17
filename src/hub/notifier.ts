import { WebSocket } from 'ws'
import type { Store } from './store.js'
import type { Participant } from '../types.js'
import { parseMentions } from '../utils.js'

export class Notifier {
  constructor(
    private store: Store,
    private wrapperConnections: Map<string, WebSocket>
  ) {
    store.on('message', (msg) => this.handleMessage(msg))
    store.on('ready', (agent) => this.handleReady(agent))
  }

  private handleMessage(msg: { from: string; content: string }): void {
    const mentions = parseMentions(msg.content)

    for (const agent of this.store.getAgents()) {
      if (agent.name === msg.from) continue // skip sender
      if (agent.pending) continue // skip pending agents

      const ws = this.wrapperConnections.get(agent.id)
      if (!ws || ws.readyState !== WebSocket.OPEN) continue

      const mentioned = mentions.includes(agent.name)
      ws.send(JSON.stringify({ type: 'notification', mentioned }))
    }
  }

  private handleReady(agent: Participant): void {
    const ws = this.wrapperConnections.get(agent.id)
    if (!ws || ws.readyState !== WebSocket.OPEN) return

    // Send identity notification to the wrapper
    ws.send(
      JSON.stringify({
        type: 'identity',
        id: agent.id,
        name: agent.name,
        role: agent.role,
      })
    )
  }
}
