import type { Cluster } from '@/features/clusters/cluster.types'
import { cn } from '@/shared/lib/cn'
import { COLORS, HotbarBadge } from './hotbar.model'
import { useHotbar } from './hotbar.store'

export function useBadge(cluster: Cluster): HotbarBadge {
  const color = useHotbar((s) => s.colors[cluster.id])
  return new HotbarBadge(cluster, color)
}

/** The hotbar's tile, small: one cluster has one color and one pair of letters everywhere. */
export function ClusterTile({ cluster, className }: { cluster: Cluster; className?: string }) {
  const badge = useBadge(cluster)
  return (
    <span
      aria-hidden
      className={cn(
        'grid size-6 shrink-0 place-items-center rounded-md text-2xs font-semibold',
        COLORS[badge.color].tile,
        className,
      )}
    >
      {badge.letters}
    </span>
  )
}
