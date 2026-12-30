import { Dot, TONES, type Tone } from '@/shared/ui/Badge'
import { cn } from '@/shared/lib/cn'
import type { PreviewCluster, PreviewFile } from './kubeconfig.store'

const STATE: Record<PreviewCluster['state'], { tone: Tone; text: (item: PreviewCluster) => string }> = {
  new: { tone: 'ok', text: () => 'Ready to add' },
  renamed: {
    tone: 'warn',
    text: (item) => `“${item.context}” is already used by another cluster, so this one gets its own name.`,
  },
  known: { tone: 'neutral', text: () => 'Already in Nens' },
  broken: { tone: 'danger', text: (item) => `Cannot connect: ${item.problem}` },
}

/** A file is worth adding when at least one of its contexts is new and could connect. */
export const addable = (file: PreviewFile) =>
  file.clusters.some((item) => item.state === 'new' || item.state === 'renamed')

export const addableCount = (files: PreviewFile[]) =>
  files
    .flatMap((file) => file.clusters)
    .filter((item) => item.state === 'new' || item.state === 'renamed').length

/**
 * What adding would do. The tick is per file, because a file is what Nens tracks:
 * its contexts come and go with it.
 */
export function PreviewTable({
  files,
  chosen,
  onToggle,
}: {
  files: PreviewFile[]
  chosen: Set<string>
  /** Absent for a paste, which is one file and always all of it. */
  onToggle?: (path: string) => void
}) {
  return (
    <ul className="max-h-72 divide-y divide-line overflow-y-auto rounded-md border border-line">
      {files.map((file) => (
        <li key={file.path} className="px-3 py-2">
          {onToggle && (
            <label className="flex items-center gap-2 pb-1 text-xs text-muted">
              <input
                type="checkbox"
                checked={chosen.has(file.path)}
                disabled={!addable(file)}
                onChange={() => onToggle(file.path)}
                className="size-3.5 shrink-0 accent-accent"
              />
              <span className="truncate font-mono" title={file.path}>
                {file.path}
              </span>
            </label>
          )}
          <ul className={cn('space-y-1.5', onToggle && 'pl-[22px]')}>
            {file.clusters.map((item) => {
              const state = STATE[item.state]
              return (
                <li key={item.context} className="grid grid-cols-[1fr_1fr] gap-3 text-sm">
                  <div className="min-w-0">
                    <div className="truncate font-medium" title={item.name}>
                      {item.name}
                    </div>
                    <div className="truncate font-mono text-xs text-faint" title={item.server}>
                      {item.server || 'no server'}
                    </div>
                  </div>
                  <div className={cn('flex min-w-0 items-start gap-1.5 text-xs', TONES[state.tone])}>
                    <span className="grid h-[1.5em] place-items-center">
                      <Dot tone={state.tone} />
                    </span>
                    <span className="min-w-0 select-text break-words">{state.text(item)}</span>
                  </div>
                </li>
              )
            })}
          </ul>
        </li>
      ))}
    </ul>
  )
}
