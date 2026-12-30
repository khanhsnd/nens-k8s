import { Plus, TriangleAlert } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useClusters } from '@/features/clusters/cluster.store'
import { ClusterNode } from '@/features/clusters/ClusterNode'
import { useKubeconfigs } from '@/features/clusters/kubeconfig.store'
import { NavTree } from '@/features/navigation/NavTree'
import { ErrorText } from '@/shared/ui/ErrorText'
import { IconButton } from '@/shared/ui/IconButton'
import { usePanelSize } from '@/shared/ui/panel.size'
import { Resizer } from '@/shared/ui/Resizer'

export function Sidebar() {
  const [width, setWidth] = usePanelSize('sidebar', { initial: 264, min: 220, max: 480 })
  const clusters = useClusters((s) => s.clusters)
  const [query, setQuery] = useState('')
  const error = useClusters((s) => s.error)
  const broken = useKubeconfigs((s) => s.files.filter((file) => file.error).length)
  const { load, openAdd, openSources } = useKubeconfigs.getState()

  useEffect(() => void load(), [load])

  return (
    <aside
      style={{ width }}
      className="relative flex max-w-[40vw] shrink-0 flex-col border-r border-line bg-surface"
    >
      <div className="flex items-center gap-1 border-b border-line px-2 py-1.5">
        <span className="flex-1 truncate pl-1 text-2xs font-semibold uppercase tracking-wider text-faint">
          Clusters
        </span>
        <IconButton
          onClick={() => openAdd()}
          label="Add clusters"
          className="grid size-6 shrink-0 place-items-center rounded text-faint transition-colors hover:bg-raised hover:text-text"
        >
          <Plus className="size-4" />
        </IconButton>
      </div>

      <div className="px-2 pt-2">
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Filter resources"
          className="w-full rounded-md border border-line bg-base px-2.5 py-1.5 text-sm text-text placeholder:text-faint outline-none focus:border-accent/60"
        />
      </div>

      {broken > 0 && (
        <button
          onClick={openSources}
          className="mx-2 mt-2 flex items-center gap-2 rounded-md bg-warn/10 px-2.5 py-1.5 text-left text-sm text-warn transition-colors hover:bg-warn/20"
        >
          <TriangleAlert className="size-4 shrink-0" />
          {broken === 1 ? 'One kubeconfig can’t be read' : `${broken} kubeconfigs can’t be read`}
        </button>
      )}
      {error && <ErrorText message={error} className="px-3 pt-2" />}

      <div className="flex-1 space-y-0.5 overflow-y-auto p-2">
        {clusters.map((cluster) => (
          <ClusterNode key={cluster.id} cluster={cluster}>
            <NavTree query={query} />
          </ClusterNode>
        ))}
        {clusters.length === 0 && (
          <p className="px-2 py-6 text-center text-sm text-faint">
            No clusters yet
          </p>
        )}
      </div>

      <Resizer edge="right" onResize={setWidth} />
    </aside>
  )
}
