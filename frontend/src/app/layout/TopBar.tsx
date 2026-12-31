import { ChevronRight, Search, SlidersHorizontal } from 'lucide-react'
import { useState } from 'react'
import { activeCluster, useClusters } from '@/features/clusters/cluster.store'
import { isProduction } from '@/features/clusters/cluster.model'
import type { Cluster } from '@/features/clusters/cluster.types'
import { ProductionTag } from '@/features/clusters/ProductionTag'
import { useBadge } from '@/features/hotbar/ClusterTile'
import { COLORS } from '@/features/hotbar/hotbar.model'
import { SettingsDialog } from '@/features/settings/SettingsDialog'
import { activeTab, useTabs } from '@/features/tabs/tab.store'
import { UpdateButton } from '@/features/updates/UpdateButton'
import { ThemeToggle } from '@/features/theme/ThemeToggle'
import { cn } from '@/shared/lib/cn'
import { IconButton } from '@/shared/ui/IconButton'

/** Which cluster everything below belongs to — the one thing that must not be guessed. */
function ClusterCrumb({ cluster }: { cluster: Cluster }) {
  const production = isProduction(cluster.name)
  const badge = useBadge(cluster)

  return (
    <>
      <span
        aria-hidden
        className={cn('absolute inset-x-0 top-0 h-[3px]', production ? 'bg-danger' : COLORS[badge.color].fill)}
      />
      <ProductionTag name={cluster.name} />
      <span
        title={cluster.name}
        className={cn('ml-1 min-w-0 truncate text-lg font-semibold', production && 'text-danger')}
      >
        {cluster.name}
      </span>
      <ChevronRight aria-hidden className="size-4 shrink-0 text-faint" />
    </>
  )
}

export function TopBar({ onOpenPalette }: { onOpenPalette: () => void }) {
  const tab = useTabs(activeTab)
  const cluster = useClusters(activeCluster)
  const [settingsOpen, setSettingsOpen] = useState(false)

  return (
    <header className="relative flex h-12 shrink-0 items-center gap-1 border-b border-line bg-surface px-4">
      {cluster && <ClusterCrumb cluster={cluster} />}
      <h1 className="shrink-0 text-lg font-semibold tracking-tight">{tab?.title ?? 'Nens'}</h1>

      <div className="ml-auto flex shrink-0 items-center">
        <UpdateButton />
      </div>

      <IconButton
        onClick={onOpenPalette}
        label="Jump to resource (Ctrl K)"
        className="grid size-8 shrink-0 place-items-center rounded-md text-muted transition-colors hover:bg-raised hover:text-text"
      >
        <Search className="size-4" />
      </IconButton>

      <ThemeToggle />

      <IconButton
        onClick={() => setSettingsOpen(true)}
        label="Settings"
        className="grid size-8 place-items-center rounded-md text-muted transition-colors hover:bg-raised hover:text-text"
      >
        <SlidersHorizontal className="size-4" />
      </IconButton>

      {settingsOpen && <SettingsDialog onClose={() => setSettingsOpen(false)} />}
    </header>
  )
}
