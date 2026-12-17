import type { Tone } from '@/shared/ui/Badge'
import type { ClusterPhase } from './cluster.types'

/** How a connection phase reads, wherever a cluster is drawn. */
export const PHASE: Record<ClusterPhase, { tone: Tone; label: string }> = {
  connected: { tone: 'ok', label: 'connected' },
  connecting: { tone: 'warn', label: 'connecting…' },
  error: { tone: 'danger', label: 'failed to connect' },
  disconnected: { tone: 'neutral', label: 'not connected' },
}
