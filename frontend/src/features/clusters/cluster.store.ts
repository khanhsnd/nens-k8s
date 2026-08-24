import { create } from 'zustand'
import { Connect, Disconnect, List, Rename } from '@bindings/go/app/ClusterAPI'
import { EventsOn } from '@bindings/runtime/runtime'
import { load, save } from '@/shared/lib/persist'
import type { Cluster } from './cluster.types'
import { FIXTURE_CLUSTERS } from './cluster.fixtures'

const KEY = 'cluster'

// Read before the store exists, so the first `save` cannot overwrite it.
const remembered = load<string | null>(KEY, null)

type ClusterState = {
  clusters: Cluster[]
  activeId: string | null
  offline: boolean
  load: () => Promise<void>
  activate: (id: string) => void
  ensure: () => Promise<void>
  connect: (id: string) => Promise<void>
  disconnect: (id: string) => Promise<void>
  rename: (id: string, name: string) => Promise<void>
}

function patch(id: string, changes: Partial<Cluster>) {
  return (state: ClusterState) => ({
    clusters: state.clusters.map((c) => (c.id === id ? { ...c, ...changes } : c)),
  })
}

export const useClusters = create<ClusterState>((set, get) => ({
  clusters: [],
  activeId: null,
  offline: false,

  load: async () => {
    // The last cluster is selected again, never connected again: connecting is
    // the user's call, and the tree shows what they left open either way.
    const first = (clusters: Cluster[]) =>
      get().activeId ??
      clusters.find((c) => c.id === remembered)?.id ??
      clusters[0]?.id ??
      null

    try {
      const clusters = (await List()) as Cluster[]
      set({ clusters, offline: false, activeId: first(clusters) })
    } catch {
      set({ clusters: FIXTURE_CLUSTERS, offline: true, activeId: first(FIXTURE_CLUSTERS) })
    }
  },

  // Selecting a cluster is not asking to connect to it: the tree it reveals is the
  // declared catalog, and reading a name off it should not open a session against
  // production. `ensure` is what turns looking into connecting.
  activate: (id) => set({ activeId: id }),

  /**
   * Connect the active cluster if it is not already on its way, called wherever
   * the user asks to *see* something — opening a view is the same intent as
   * pressing Connect, and having to press both is the friction this removes.
   *
   * A failed cluster is retried, because asking for a view again is what a person
   * does instead of hunting for the Retry button.
   */
  ensure: async () => {
    const id = get().activeId
    if (!id) return

    const phase = get().clusters.find((c) => c.id === id)?.phase
    if (phase === 'connected' || phase === 'connecting') return
    await get().connect(id)
  },

  connect: async (id) => {
    if (get().offline) {
      const fixture = FIXTURE_CLUSTERS.find((c) => c.id === id)
      return set(patch(id, { phase: 'connected', version: fixture?.version ?? '' }))
    }
    try {
      const cluster = (await Connect(id)) as Cluster
      set(patch(id, cluster))
    } catch (error) {
      set(patch(id, { phase: 'error', error: String(error) }))
    }
  },

  disconnect: async (id) => {
    if (!get().offline) await Disconnect(id)
    set(patch(id, { phase: 'disconnected', version: '' }))
  },

  rename: async (id, name) => {
    const next = name.trim()
    if (next === '') return
    if (!get().offline) await Rename(id, next)
    set(patch(id, { name: next }))
  },
}))

useClusters.subscribe(({ activeId }) => save(KEY, activeId))

export function subscribeClusterEvents() {
  try {
    return EventsOn('cluster:changed', (cluster: Cluster) => {
      useClusters.setState((state) => ({
        clusters: state.clusters.map((c) => (c.id === cluster.id ? cluster : c)),
      }))
    })
  } catch {
    return () => {}
  }
}

export function activeCluster(state: ClusterState): Cluster | null {
  return state.clusters.find((c) => c.id === state.activeId) ?? null
}
