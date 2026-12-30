import { create } from 'zustand'
import {
  Add,
  Import,
  Inspect,
  InspectContent,
  List,
  Pick,
  PickFolder,
  Remove,
} from '@bindings/go/app/KubeconfigAPI'
import { hasBridge } from '@/shared/lib/bridge'
import { useClusters } from './cluster.store'

export type KubeconfigFile = {
  path: string
  contexts: number
  clusters: string[]
  removable: boolean
  imported: boolean
  error: string
}

export type PreviewCluster = {
  name: string
  context: string
  server: string
  state: 'new' | 'renamed' | 'known' | 'broken'
  problem: string
}

export type PreviewFile = { path: string; clusters: PreviewCluster[] }

export type Preview = { files: PreviewFile[]; skipped: number }

/** How the Add dialog opens: on its fields, or straight into one way of adding. */
export type AddStart = 'path' | 'file' | 'folder' | 'paste'

type OpenDialog = { kind: 'add'; start: AddStart } | { kind: 'sources' } | null

type KubeconfigState = {
  files: KubeconfigFile[]
  error: string | null
  busy: boolean
  dialog: OpenDialog
  openAdd: (start?: AddStart) => void
  openSources: () => void
  closeDialog: () => void
  load: () => Promise<void>
  pick: () => Promise<string>
  pickFolder: () => Promise<string>
  inspect: (path: string) => Promise<Preview>
  inspectContent: (content: string) => Promise<Preview>
  /** Both answer with the ids that were not listed before, or null when it failed. */
  add: (paths: string[]) => Promise<string[] | null>
  paste: (content: string) => Promise<string[] | null>
  remove: (path: string) => Promise<void>
}

export const DESKTOP_ONLY =
  'Managing kubeconfigs needs the desktop app — the browser preview has no bridge.'

export function reason(error: unknown) {
  return error instanceof Error ? error.message : String(error)
}

const ids = () => useClusters.getState().clusters.map((cluster) => cluster.id)

async function mutate(action: () => Promise<unknown>): Promise<string[] | null> {
  if (!hasBridge()) {
    useKubeconfigs.setState({ error: DESKTOP_ONLY })
    return null
  }

  const before = new Set(ids())
  useKubeconfigs.setState({ busy: true, error: null })
  try {
    await action()
    await useClusters.getState().load()
    await useKubeconfigs.getState().load()
    return ids().filter((id) => !before.has(id))
  } catch (error) {
    useKubeconfigs.setState({ error: reason(error) })
    return null
  } finally {
    useKubeconfigs.setState({ busy: false })
  }
}

async function choose(dialog: () => Promise<string>): Promise<string> {
  if (!hasBridge()) {
    useKubeconfigs.setState({ error: DESKTOP_ONLY })
    return ''
  }
  try {
    return await dialog()
  } catch (error) {
    useKubeconfigs.setState({ error: reason(error) })
    return ''
  }
}

async function look(read: () => Promise<unknown>): Promise<Preview> {
  if (!hasBridge()) throw new Error(DESKTOP_ONLY)
  return (await read()) as Preview
}

export const useKubeconfigs = create<KubeconfigState>((set) => ({
  files: [],
  error: null,
  busy: false,
  dialog: null,

  openAdd: (start = 'path') => set({ dialog: { kind: 'add', start }, error: null }),
  openSources: () => set({ dialog: { kind: 'sources' }, error: null }),
  closeDialog: () => set({ dialog: null, error: null }),

  load: async () => {
    if (!hasBridge()) return
    try {
      set({ files: (await List()) as KubeconfigFile[] })
    } catch (error) {
      set({ error: reason(error) })
    }
  },

  pick: () => choose(Pick),
  pickFolder: () => choose(PickFolder),
  inspect: (path) => look(() => Inspect(path)),
  inspectContent: (content) => look(() => InspectContent(content)),

  add: (paths) => mutate(() => Add(paths)),
  paste: (content) => mutate(() => Import(content)),
  remove: async (path) => {
    await mutate(() => Remove(path))
  },
}))
