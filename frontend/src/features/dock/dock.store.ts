import { create } from 'zustand'
import type { ResourceRef } from '@/features/resources/resource.types'

type DockBase = {
  id: string
  title: string
  subtitle: string
}

export type DockTool = DockBase &
  (
    | { kind: 'logs'; ref: ResourceRef }
    | {
        kind: 'shell'
        ref: ResourceRef
        /** Set for a node shell: the terminal runs a privileged pod on this node. */
        node?: string
      }
    /** A shell on this machine with KUBECONFIG set to one cluster — Lens's terminal. */
    | { kind: 'local'; clusterId: string }
  )

/** The cluster a tool is attached to, which outlives whichever one is selected. */
export const clusterOf = (tool: DockTool) =>
  tool.kind === 'local' ? tool.clusterId : tool.ref.clusterId

export type DockKind = DockTool['kind']

type DockState = {
  tools: DockTool[]
  activeId: string | null
  maximized: boolean
  open: (tool: DockTool) => void
  activate: (id: string) => void
  close: (id: string) => void
  toggleMaximized: () => void
}

export const useDock = create<DockState>((set) => ({
  tools: [],
  activeId: null,
  maximized: false,

  open: (tool) =>
    set((state) => ({
      tools: state.tools.some((item) => item.id === tool.id) ? state.tools : [...state.tools, tool],
      activeId: tool.id,
    })),

  activate: (id) => set({ activeId: id }),

  close: (id) =>
    set((state) => {
      const index = state.tools.findIndex((item) => item.id === id)
      if (index < 0) return state

      const tools = state.tools.filter((item) => item.id !== id)
      return {
        tools,
        activeId:
          state.activeId === id
            ? (tools[Math.min(index, tools.length - 1)]?.id ?? null)
            : state.activeId,
        maximized: tools.length > 0 && state.maximized,
      }
    }),

  toggleMaximized: () => set((state) => ({ maximized: !state.maximized })),
}))

export function openLogsTool(ref: ResourceRef) {
  useDock.getState().open({
    id: `logs:${ref.uid}`,
    kind: 'logs',
    title: ref.name,
    subtitle: ref.namespace,
    ref,
  })
}

export function openShellTool(ref: ResourceRef) {
  useDock.getState().open({
    id: `shell:${ref.uid}`,
    kind: 'shell',
    title: ref.name,
    subtitle: ref.namespace,
    ref,
  })
}

export function openNodeShellTool(ref: ResourceRef) {
  useDock.getState().open({
    id: `shell:${ref.uid}`,
    kind: 'shell',
    title: ref.name,
    subtitle: 'node',
    ref,
    node: ref.name,
  })
}

let localCount = 0

/** Every call is a new shell, as Lens's "+" is: two terminals side by side is the point. */
export function openLocalTerminal(clusterId: string, clusterName: string) {
  localCount += 1
  useDock.getState().open({
    id: `local:${localCount}`,
    kind: 'local',
    title: localCount === 1 ? 'Terminal' : `Terminal ${localCount}`,
    subtitle: clusterName,
    clusterId,
  })
}

/**
 * The status bar's button: bring back a terminal for this cluster if one is open,
 * otherwise start one.
 */
export function focusLocalTerminal(clusterId: string, clusterName: string) {
  const { tools, activate } = useDock.getState()
  const existing = tools.findLast((tool) => tool.kind === 'local' && tool.clusterId === clusterId)
  if (existing) activate(existing.id)
  else openLocalTerminal(clusterId, clusterName)
}
