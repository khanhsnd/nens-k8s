import { create } from 'zustand'
import { checkForUpdate, installUpdate, openReleasePage } from './update.api'
import type { UpdateStatus } from './update.types'

type UpdateState = {
  status: UpdateStatus | null
  checking: boolean
  installing: boolean
  error: string | null
  /** When the last check landed — a check that changes nothing still has to look answered. */
  checkedAt: number | null
  check: () => Promise<void>
  /** Checks now and every few hours; returns how to stop. */
  watch: () => () => void
  install: () => Promise<void>
  openRelease: () => Promise<void>
}

// Often enough to hear of a release the same day, and nothing like enough to matter
// to github.com from a whole office.
const INTERVAL = 4 * 60 * 60 * 1000

/**
 * A development build never reaches the network — a local tree
 * must not offer to replace itself with a published build.
 */
export const useUpdates = create<UpdateState>((set, get) => ({
  status: null,
  checking: false,
  installing: false,
  error: null,
  checkedAt: null,

  check: async () => {
    set({ checking: true, error: null })
    try {
      set({ status: await checkForUpdate(), checking: false, checkedAt: Date.now() })
    } catch (error) {
      set({ checking: false, error: String(error) })
    }
  },

  watch: () => {
    void get().check()
    const timer = window.setInterval(() => void get().check(), INTERVAL)
    return () => clearInterval(timer)
  },

  // Install quits the app when the installer starts, so nothing here has to
  // clear `installing` on the way out.
  install: async () => {
    set({ installing: true, error: null })
    try {
      await installUpdate()
    } catch (error) {
      set({ installing: false, error: String(error) })
    }
  },

  openRelease: async () => {
    try {
      await openReleasePage()
    } catch (error) {
      set({ error: String(error) })
    }
  },
}))
