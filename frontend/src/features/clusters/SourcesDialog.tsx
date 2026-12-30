import { FileText, FolderSearch, Plus, Trash2, TriangleAlert } from 'lucide-react'
import { useEffect, useState } from 'react'
import { revealPath } from '@/features/settings/settings.api'
import { cn } from '@/shared/lib/cn'
import { Dialog } from '@/shared/ui/Dialog'
import { ErrorText } from '@/shared/ui/ErrorText'
import { IconButton } from '@/shared/ui/IconButton'
import { useKubeconfigs, type KubeconfigFile } from './kubeconfig.store'

function summary(file: KubeconfigFile): string {
  const names = file.clusters.join(', ')
  if (names === '') return file.contexts > 0 ? 'Already provided by another file' : 'No clusters'
  return file.removable ? names : `${names} · loaded by default`
}

function Source({ file }: { file: KubeconfigFile }) {
  const busy = useKubeconfigs((s) => s.busy)
  const remove = useKubeconfigs((s) => s.remove)
  const [asking, setAsking] = useState(false)
  const Icon = file.error ? TriangleAlert : FileText

  return (
    <li className="py-2.5">
      <div className="flex items-start gap-2.5">
        <Icon className={cn('mt-0.5 size-4 shrink-0', file.error ? 'text-danger' : 'text-faint')} />
        <div className="min-w-0 flex-1">
          <div className="truncate font-mono text-sm" title={file.path}>
            {file.path}
          </div>
          {file.error ? (
            <ErrorText message={file.error} />
          ) : (
            <div className="break-words text-xs text-faint">{summary(file)}</div>
          )}
        </div>
        <IconButton
          label="Show this file in the file manager"
          onClick={() => void revealPath(file.path)}
          className="grid size-7 shrink-0 place-items-center rounded text-muted transition-colors hover:bg-raised hover:text-text"
        >
          <FolderSearch className="size-4" />
        </IconButton>
        {file.removable && (
          <IconButton
            label="Remove from Nens"
            onClick={() => setAsking(true)}
            className="grid size-7 shrink-0 place-items-center rounded text-muted transition-colors hover:bg-raised hover:text-danger"
          >
            <Trash2 className="size-4" />
          </IconButton>
        )}
      </div>

      {asking && (
        <div className="ml-[26px] mt-2 flex items-center gap-2 rounded-md bg-danger/10 px-3 py-2 text-sm">
          <span className="min-w-0 flex-1">
            {file.imported
              ? 'This was pasted into Nens. Removing it deletes the only copy Nens has.'
              : 'Nens stops reading this file. The file itself stays where it is.'}
          </span>
          <button
            autoFocus
            onClick={() => setAsking(false)}
            className="shrink-0 rounded-md px-2.5 py-1 text-muted hover:text-text"
          >
            Keep
          </button>
          <button
            disabled={busy}
            onClick={() => void remove(file.path)}
            className="shrink-0 rounded-md bg-danger px-2.5 py-1 font-medium text-base disabled:opacity-40"
          >
            {file.imported ? 'Delete' : 'Remove'}
          </button>
        </div>
      )}
    </li>
  )
}

export function SourcesDialog({ onClose }: { onClose: () => void }) {
  const files = useKubeconfigs((s) => s.files)
  const error = useKubeconfigs((s) => s.error)
  const { load, openAdd } = useKubeconfigs.getState()
  const broken = files.filter((file) => file.error).length

  useEffect(() => void load(), [load])

  return (
    <Dialog title="Kubeconfig sources" onClose={onClose} wide>
      <div className="px-4 py-2">
        {broken > 0 && (
          <p className="my-2 rounded-md bg-warn/10 px-3 py-2 text-sm text-warn">
            {broken === 1 ? 'One file can’t be read.' : `${broken} files can’t be read.`} Clusters
            from the other files still work. Fix the file, or remove it from Nens.
          </p>
        )}
        {error && <ErrorText message={error} className="py-2" />}
        {files.length === 0 ? (
          <p className="py-6 text-center text-sm text-faint">No kubeconfig has been found or added.</p>
        ) : (
          <ul className="divide-y divide-line">
            {files.map((file) => (
              <Source key={file.path} file={file} />
            ))}
          </ul>
        )}
      </div>
      <div className="flex justify-end gap-2 border-t border-line px-4 py-3">
        <button
          onClick={() => openAdd()}
          className="mr-auto flex items-center gap-1.5 rounded-md border border-line-strong px-3 py-1.5 text-sm text-muted transition-colors hover:bg-raised hover:text-text"
        >
          <Plus className="size-3.5" />
          Add clusters
        </button>
        <button
          onClick={onClose}
          className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-base"
        >
          Done
        </button>
      </div>
    </Dialog>
  )
}
