import { Terminal } from 'lucide-react'
import { useEffect } from 'react'
import { activeCluster, useClusters } from '@/features/clusters/cluster.store'
import { cn } from '@/shared/lib/cn'
import { focusLocalTerminal, useDock } from './dock.store'

/**
 * The status bar's Terminal button, as in Lens: a shell on this machine whose
 * kubeconfig is the active cluster. Ctrl/⌘+` does the same from anywhere.
 */
export function TerminalButton() {
  const cluster = useClusters(activeCluster)
  const open = useDock((state) =>
    state.tools.some((tool) => tool.id === state.activeId && tool.kind === 'local'),
  )

  useEffect(() => {
    if (!cluster) return

    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key === '`') {
        event.preventDefault()
        focusLocalTerminal(cluster.id, cluster.name)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [cluster])

  return (
    <button
      disabled={!cluster}
      onClick={() => cluster && focusLocalTerminal(cluster.id, cluster.name)}
      title={cluster ? `Open a terminal for ${cluster.name} (Ctrl+\`)` : 'Select a cluster first'}
      className={cn(
        'flex h-full items-center gap-1.5 px-2 transition-colors disabled:pointer-events-none disabled:opacity-50',
        open ? 'bg-raised text-text' : 'text-muted hover:bg-raised hover:text-text',
      )}
    >
      <Terminal className="size-3.5" />
      Terminal
    </button>
  )
}
