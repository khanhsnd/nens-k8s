import { ClipboardPaste, FileSearch, FolderOpen } from 'lucide-react'
import { cn } from '@/shared/lib/cn'
import { useKubeconfigs, type AddStart } from './kubeconfig.store'

const WAYS: { start: AddStart; label: string; icon: typeof FileSearch }[] = [
  { start: 'file', label: 'Choose a file', icon: FileSearch },
  { start: 'folder', label: 'Choose a folder', icon: FolderOpen },
  { start: 'paste', label: 'Paste YAML', icon: ClipboardPaste },
]

export function FirstRun() {
  const openAdd = useKubeconfigs((s) => s.openAdd)

  return (
    <div className="grid min-h-0 flex-1 place-items-center bg-base p-6">
      <div className="w-full max-w-sm space-y-4">
        <div className="space-y-1.5">
          <h2 className="text-lg font-semibold">Add your first cluster</h2>
          <p className="text-md text-muted">
            Nens found no clusters in your default kubeconfig. Point it at one to begin. It reads
            the file where it is and never changes it.
          </p>
        </div>
        <div className="space-y-2">
          {WAYS.map(({ start, label, icon: Icon }, index) => (
            <button
              key={start}
              onClick={() => openAdd(start)}
              className={cn(
                'flex h-10 w-full items-center justify-center gap-2 rounded-md text-md font-medium transition-colors',
                index === 0
                  ? 'bg-accent text-base hover:opacity-90'
                  : 'border border-line-strong bg-surface text-text hover:bg-raised',
              )}
            >
              <Icon className="size-4" />
              {label}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
