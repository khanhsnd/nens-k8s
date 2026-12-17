import { create } from 'zustand'
import { useClusters } from '@/features/clusters/cluster.store'
import { load, save } from '@/shared/lib/persist'
import { moved, type HotbarColor } from './hotbar.model'

const KEY = 'hotbar'

type Saved = { pinned: string[] | null; colors: Record<string, HotbarColor> }

const remembered = load<Saved>(KEY, { pinned: null, colors: {} })

type HotbarState = Saved & {
  pin: (id: string) => void
  unpin: (id: string) => void
  move: (id: string, index: number) => void
  setColor: (id: string, color: HotbarColor) => void
}

/**
 * The first change to a bar nobody arranged yet starts from what it was showing —
 * every cluster — so unpinning one does not empty the rest.
 */
function arranged(pinned: string[] | null): string[] {
  return pinned ?? useClusters.getState().clusters.map((cluster) => cluster.id)
}

export const useHotbar = create<HotbarState>((set) => ({
  ...remembered,

  pin: (id) =>
    set((state) => {
      const list = arranged(state.pinned)
      return { pinned: list.includes(id) ? list : [...list, id] }
    }),

  unpin: (id) => set((state) => ({ pinned: arranged(state.pinned).filter((item) => item !== id) })),

  move: (id, index) => set((state) => ({ pinned: moved(arranged(state.pinned), id, index) })),

  setColor: (id, color) => set((state) => ({ colors: { ...state.colors, [id]: color } })),
}))

useHotbar.subscribe(({ pinned, colors }) => save(KEY, { pinned, colors }))

/** Whether a cluster has a tile — true for all of them until the bar is arranged. */
export const isPinned = (state: Saved, id: string) => state.pinned === null || state.pinned.includes(id)
