import type { Cluster } from '@/features/clusters/cluster.types'

export type HotbarColor = 'accent' | 'info' | 'ok' | 'warn' | 'danger' | 'neutral'

/** Every class is spelled out whole, so Tailwind can see it. */
export const COLORS: Record<HotbarColor, { label: string; tile: string; fill: string }> = {
  accent: { label: 'Blue', tile: 'bg-accent text-base', fill: 'bg-accent' },
  info: { label: 'Indigo', tile: 'bg-info text-base', fill: 'bg-info' },
  ok: { label: 'Green', tile: 'bg-ok text-base', fill: 'bg-ok' },
  warn: { label: 'Amber', tile: 'bg-warn text-base', fill: 'bg-warn' },
  danger: { label: 'Red', tile: 'bg-danger text-base', fill: 'bg-danger' },
  neutral: { label: 'Gray', tile: 'bg-overlay text-muted border border-line-strong', fill: 'bg-faint' },
}

/** Red is left out of the automatic colors: it should mean what the user meant by it. */
const AUTOMATIC: HotbarColor[] = ['accent', 'info', 'ok', 'warn']

/** Ctrl+1 … Ctrl+9 reach the first nine items. */
export const SHORTCUTS = 9

/**
 * What a hotbar tile shows for a cluster. The two letters are the first and the
 * *last* word of the name, not the first two: `fim-dev` and `fim-prod` share their
 * first word, and an icon bar whose tiles all read "FI" is the reason the old
 * cluster rail was removed.
 */
export class HotbarBadge {
  constructor(
    private readonly cluster: Cluster,
    private readonly chosen: HotbarColor | undefined,
  ) {}

  get letters(): string {
    const words = HotbarBadge.words(this.cluster.name)
    if (words.length === 0) return '?'
    if (words.length === 1) return words[0].slice(0, 2).toUpperCase()
    return (words[0][0] + words[words.length - 1][0]).toUpperCase()
  }

  get color(): HotbarColor {
    return this.chosen ?? AUTOMATIC[HotbarBadge.hash(this.cluster.id) % AUTOMATIC.length]
  }

  /**
   * An EKS context is an ARN and a GKE one is `gke_project_zone_name`: the part a
   * person calls the cluster is the last one, so the prefix is dropped first.
   */
  private static words(name: string): string[] {
    const arn = /^arn:aws:eks:[^/]*\/(.+)$/.exec(name)
    const plain = arn ? arn[1] : name
    return plain.split(/[-_.:/@()\s]+/).filter((word) => /[a-z0-9]/i.test(word))
  }

  /** Stable across launches, so a cluster keeps its color without storing one. */
  private static hash(text: string): number {
    let hash = 0
    for (const char of text) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
    return hash
  }
}

/**
 * The pinned ids resolved against the clusters the kubeconfigs name now. A pin
 * whose context is gone is skipped rather than shown dead, and kept, so the tile
 * comes back if the file does. `null` means the user never arranged the bar, and
 * every cluster is on it — an empty bar on first launch explains nothing.
 */
export function pinnedClusters(pinned: string[] | null, clusters: Cluster[]): Cluster[] {
  if (pinned === null) return clusters
  const byId = new Map(clusters.map((cluster) => [cluster.id, cluster]))
  return pinned.flatMap((id) => byId.get(id) ?? [])
}

/** `id` moved to sit at `index` of the list, every other item keeping its order. */
export function moved(list: string[], id: string, index: number): string[] {
  const rest = list.filter((item) => item !== id)
  const at = Math.max(0, Math.min(index, rest.length))
  return [...rest.slice(0, at), id, ...rest.slice(at)]
}
