import {
  Maximize2,
  Minimize2,
  Plus,
  ScrollText,
  SquareTerminal,
  Terminal,
  X,
  type LucideIcon,
} from 'lucide-react'
import { activeCluster, useClusters } from '@/features/clusters/cluster.store'
import { isProduction } from '@/features/clusters/cluster.model'
import type { Cluster } from '@/features/clusters/cluster.types'
import { ClusterTile, useBadge } from '@/features/hotbar/ClusterTile'
import { COLORS } from '@/features/hotbar/hotbar.model'
import { LogPanel } from '@/features/logs/LogPanel'
import { LocalTerminalPanel } from '@/features/terminal/LocalTerminalPanel'
import { TerminalPanel } from '@/features/terminal/TerminalPanel'
import { cn } from '@/shared/lib/cn'
import { IconButton } from '@/shared/ui/IconButton'
import { usePanelSize } from '@/shared/ui/panel.size'
import { Resizer } from '@/shared/ui/Resizer'
import { clusterOf, openLocalTerminal, useDock, type DockKind, type DockTool } from './dock.store'

const ICONS: Record<DockKind, LucideIcon> = {
  logs: ScrollText,
  shell: SquareTerminal,
  local: Terminal,
}

const BOUNDS = { initial: 340, min: 140, max: 1400 }

const NOUNS: Record<DockKind, string> = { logs: 'These logs are', shell: 'This shell is', local: 'This terminal is' }

/** Said only when the panel and the views above it are on different clusters. */
function Elsewhere({ kind, cluster, viewing }: { kind: DockKind; cluster: Cluster; viewing: Cluster }) {
  const badge = useBadge(cluster)
  return (
    <div className={cn('flex shrink-0 items-center gap-2 px-3 py-1 text-sm', isProduction(cluster.name) ? 'bg-danger text-base' : COLORS[badge.color].tile)}>
      <span className="truncate font-semibold">
        {NOUNS[kind]} in {cluster.name}
      </span>
      <span className="truncate">You are viewing {viewing.name} above</span>
    </div>
  )
}

function Tab({
  tool,
  active,
  onActivate,
  onClose,
}: {
  tool: DockTool
  active: boolean
  onActivate: () => void
  onClose: () => void
}) {
  const Icon = ICONS[tool.kind]
  const cluster = useClusters((s) => s.clusters.find((item) => item.id === clusterOf(tool)))

  return (
    <div
      onPointerDown={onActivate}
      className={cn(
        'flex h-7 max-w-80 shrink-0 items-center gap-1.5 rounded-md px-2 text-sm transition-colors',
        active ? 'bg-raised text-text' : 'text-muted hover:bg-raised/60 hover:text-text',
      )}
    >
      {cluster && <ClusterTile cluster={cluster} className="size-5" />}
      <Icon className="size-3.5 shrink-0 text-faint" />
      <span className="truncate">{tool.title}</span>
      <span className="max-w-32 shrink-0 truncate text-xs text-faint">
        {cluster?.name ?? clusterOf(tool)}
        {tool.kind !== 'local' && tool.subtitle && ` / ${tool.subtitle}`}
      </span>

      <IconButton
        label="Close"
        side="top"
        onClick={(event) => {
          event.stopPropagation()
          onClose()
        }}
        className="grid size-4 shrink-0 place-items-center rounded text-faint hover:bg-overlay hover:text-text"
      >
        <X className="size-3" />
      </IconButton>
    </div>
  )
}

export function Dock() {
  const tools = useDock((state) => state.tools)
  const activeId = useDock((state) => state.activeId)
  const maximized = useDock((state) => state.maximized)
  const activate = useDock((state) => state.activate)
  const close = useDock((state) => state.close)
  const toggleMaximized = useDock((state) => state.toggleMaximized)
  const cluster = useClusters(activeCluster)
  const clusters = useClusters((s) => s.clusters)
  const owner = (tool: DockTool) => clusters.find((item) => item.id === clusterOf(tool))

  const [height, setHeight] = usePanelSize('dock', BOUNDS)

  if (tools.length === 0) return null

  return (
    <section
      style={maximized ? undefined : { height }}
      className={cn(
        'relative flex shrink-0 flex-col border-t border-line bg-surface',
        maximized ? 'min-h-0 flex-1' : 'max-h-[80vh]',
      )}
    >
      {!maximized && <Resizer edge="top" onResize={setHeight} />}

      <div className="flex h-9 shrink-0 items-center gap-1 border-b border-line px-2">
        {tools.map((tool) => (
          <Tab
            key={tool.id}
            tool={tool}
            active={tool.id === activeId}
            onActivate={() => activate(tool.id)}
            onClose={() => close(tool.id)}
          />
        ))}

        {cluster && (
          <IconButton
            onClick={() => openLocalTerminal(cluster.id, cluster.name)}
            label={`New terminal for ${cluster.name}`}
            className="grid size-6 shrink-0 place-items-center rounded text-muted transition-colors hover:bg-raised hover:text-text"
          >
            <Plus className="size-3.5" />
          </IconButton>
        )}

        <IconButton
          onClick={toggleMaximized}
          label={maximized ? 'Restore the panel' : 'Maximise the panel'}
          className="ml-auto grid size-6 shrink-0 place-items-center rounded text-muted transition-colors hover:bg-raised hover:text-text"
        >
          {maximized ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
        </IconButton>
      </div>

      {/* Inactive tools stay mounted so switching tabs never restarts a stream. */}
      {tools.map((tool) => (
        <div
          key={tool.id}
          className={cn('min-h-0 flex-1 flex-col', tool.id === activeId ? 'flex' : 'hidden')}
        >
          {cluster && owner(tool) && owner(tool) !== cluster && (
            <Elsewhere kind={tool.kind} cluster={owner(tool)!} viewing={cluster} />
          )}
          {tool.kind === 'logs' && <LogPanel target={tool.ref} />}
          {tool.kind === 'shell' && <TerminalPanel target={tool.ref} node={tool.node} />}
          {tool.kind === 'local' && <LocalTerminalPanel id={tool.id} clusterId={tool.clusterId} />}
        </div>
      ))}
    </section>
  )
}
