import { Plus } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { AddClusterDialog } from '@/features/clusters/AddClusterDialog'
import { PHASE } from '@/features/clusters/cluster.phase'
import { useClusters } from '@/features/clusters/cluster.store'
import type { Cluster } from '@/features/clusters/cluster.types'
import { ClusterSettingsDialog } from '@/features/clusters/ClusterSettingsDialog'
import { cn } from '@/shared/lib/cn'
import { Dot } from '@/shared/ui/Badge'
import { ContextMenu, type MenuAction } from '@/shared/ui/ContextMenu'
import { Tooltip } from '@/shared/ui/Tooltip'
import { COLORS, HotbarBadge, pinnedClusters, SHORTCUTS, type HotbarColor } from './hotbar.model'
import { useHotbar } from './hotbar.store'

type Spot = { x: number; y: number }

const MOD = /Mac/.test(navigator.platform) ? '⌘' : 'Ctrl+'

/**
 * Switching from the hotbar is asking to *use* that cluster — the open tabs turn
 * into its views — so it connects, the same way opening a view from the tree does.
 */
function useSwitch() {
  const activate = useClusters((s) => s.activate)
  const ensure = useClusters((s) => s.ensure)
  return (id: string) => {
    activate(id)
    void ensure()
  }
}

function Details({ cluster, shortcut }: { cluster: Cluster; shortcut: number | null }) {
  const phase = PHASE[cluster.phase]
  return (
    <div className="space-y-0.5">
      <div className="font-semibold">{cluster.name}</div>
      {cluster.context !== cluster.name && (
        <div className="font-mono text-2xs text-muted">{cluster.context}</div>
      )}
      <div className="font-mono text-2xs text-muted">{cluster.server}</div>
      <div className="flex items-center gap-1.5 text-2xs text-muted">
        <Dot tone={phase.tone} />
        {phase.label}
        {cluster.phase === 'connected' && cluster.version && ` · ${cluster.version}`}
        {shortcut !== null && <span className="ml-auto pl-3 text-faint">{MOD + shortcut}</span>}
      </div>
    </div>
  )
}

function Tile({
  cluster,
  index,
  active,
  color,
  dragging,
  onSelect,
  onMenu,
  onDragStart,
  onDrop,
}: {
  cluster: Cluster
  index: number
  active: boolean
  color: HotbarColor | undefined
  dragging: string | null
  onSelect: () => void
  onMenu: (spot: Spot) => void
  onDragStart: () => void
  onDrop: () => void
}) {
  const [over, setOver] = useState(false)
  const badge = new HotbarBadge(cluster, color)
  const phase = PHASE[cluster.phase]
  const shortcut = index < SHORTCUTS ? index + 1 : null

  return (
    <div className="relative flex w-full justify-center">
      {active && <span className="absolute left-0 top-1.5 h-6 w-[3px] rounded-r bg-accent" />}

      <Tooltip label={<Details cluster={cluster} shortcut={shortcut} />} side="right">
        <button
          aria-label={`Switch to ${cluster.name}`}
          draggable
          onClick={onSelect}
          onContextMenu={(event) => {
            event.preventDefault()
            onMenu({ x: event.clientX, y: event.clientY })
          }}
          onDragStart={(event) => {
            event.dataTransfer.effectAllowed = 'move'
            onDragStart()
          }}
          onDragOver={(event) => {
            if (!dragging || dragging === cluster.id) return
            event.preventDefault()
            setOver(true)
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(event) => {
            event.preventDefault()
            setOver(false)
            onDrop()
          }}
          className={cn(
            'relative grid size-9 place-items-center rounded-lg text-xs font-bold tracking-wide transition-all',
            COLORS[badge.color].tile,
            active
              ? 'ring-2 ring-accent ring-offset-2 ring-offset-base'
              : 'opacity-75 hover:opacity-100',
            cluster.phase === 'disconnected' && !active && 'saturate-50',
            over && 'ring-2 ring-accent/60',
            dragging === cluster.id && 'opacity-40',
          )}
        >
          {badge.letters}
          <span
            aria-label={phase.label}
            className="absolute -bottom-0.5 -right-0.5 grid size-3 place-items-center rounded-full bg-base"
          >
            <Dot tone={phase.tone} />
          </span>
        </button>
      </Tooltip>
    </div>
  )
}

/**
 * The Lens-style strip of pinned clusters at the window's left edge: one click,
 * or Ctrl+1…9, switches cluster without opening the tree. The tree stays the
 * place to read names; the bar is for the few clusters someone flips between.
 */
export function Hotbar() {
  const clusters = useClusters((s) => s.clusters)
  const activeId = useClusters((s) => s.activeId)
  const connect = useClusters((s) => s.connect)
  const disconnect = useClusters((s) => s.disconnect)
  const pinned = useHotbar((s) => s.pinned)
  const colors = useHotbar((s) => s.colors)
  const { pin, unpin, move, setColor } = useHotbar.getState()
  const select = useSwitch()

  const items = useMemo(() => pinnedClusters(pinned, clusters), [pinned, clusters])
  const unpinned = clusters.filter((cluster) => !items.includes(cluster))

  const [menu, setMenu] = useState<{ spot: Spot; actions: MenuAction[] } | null>(null)
  const [dragging, setDragging] = useState<string | null>(null)
  const [settings, setSettings] = useState<Cluster | null>(null)
  const [adding, setAdding] = useState(false)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return
      const digit = Number(event.key)
      if (!Number.isInteger(digit) || digit < 1 || digit > SHORTCUTS) return
      const target = items[digit - 1]
      if (!target) return
      event.preventDefault()
      select(target.id)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [items, select])

  const tileActions = (cluster: Cluster): MenuAction[] => {
    const live = cluster.phase === 'connected' || cluster.phase === 'connecting'
    const chosen = new HotbarBadge(cluster, colors[cluster.id]).color
    return [
      live
        ? { label: 'Disconnect', onSelect: () => void disconnect(cluster.id) }
        : { label: 'Connect', onSelect: () => void connect(cluster.id) },
      { label: 'Cluster settings…', onSelect: () => setSettings(cluster) },
      ...(Object.keys(COLORS) as HotbarColor[]).map((color, index) => ({
        label: COLORS[color].label,
        checked: color === chosen,
        icon: <span className={cn('size-3 shrink-0 rounded-sm', COLORS[color].tile)} />,
        separated: index === 0,
        onSelect: () => setColor(cluster.id, color),
      })),
      { label: 'Remove from hotbar', separated: true, onSelect: () => unpin(cluster.id) },
    ]
  }

  const addActions = (): MenuAction[] => [
    ...unpinned.map((cluster) => ({ label: `Pin ${cluster.name}`, onSelect: () => pin(cluster.id) })),
    {
      label: 'Add kubeconfig…',
      separated: unpinned.length > 0,
      onSelect: () => setAdding(true),
    },
  ]

  return (
    <nav
      aria-label="Cluster hotbar"
      className="flex w-14 shrink-0 flex-col items-center gap-2.5 overflow-y-auto border-r border-line bg-base py-2.5"
      onDragEnd={() => setDragging(null)}
    >
      {items.map((cluster, index) => (
        <Tile
          key={cluster.id}
          cluster={cluster}
          index={index}
          active={cluster.id === activeId}
          color={colors[cluster.id]}
          dragging={dragging}
          onSelect={() => select(cluster.id)}
          onMenu={(spot) => setMenu({ spot, actions: tileActions(cluster) })}
          onDragStart={() => setDragging(cluster.id)}
          onDrop={() => {
            if (dragging) move(dragging, index)
            setDragging(null)
          }}
        />
      ))}

      <Tooltip label="Pin a cluster or add a kubeconfig" side="right">
        <button
          aria-label="Pin a cluster or add a kubeconfig"
          onClick={(event) => {
            const box = event.currentTarget.getBoundingClientRect()
            setMenu({ spot: { x: box.right + 6, y: box.top }, actions: addActions() })
          }}
          className="grid size-9 shrink-0 place-items-center rounded-lg border border-dashed border-line-strong text-faint transition-colors hover:border-accent hover:text-accent"
        >
          <Plus className="size-4" />
        </button>
      </Tooltip>

      {menu && <ContextMenu at={menu.spot} actions={menu.actions} onClose={() => setMenu(null)} />}
      {settings && <ClusterSettingsDialog cluster={settings} onClose={() => setSettings(null)} />}
      <AddClusterDialog open={adding} onClose={() => setAdding(false)} />
    </nav>
  )
}
