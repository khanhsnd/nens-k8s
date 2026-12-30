import { ClipboardPaste, FileSearch, FolderOpen, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Dialog } from '@/shared/ui/Dialog'
import { ErrorText } from '@/shared/ui/ErrorText'
import { notify } from '@/shared/ui/toast.store'
import { useClusters } from './cluster.store'
import { reason, useKubeconfigs, type AddStart, type Preview } from './kubeconfig.store'
import { addable, addableCount, PreviewTable } from './PreviewTable'

const SETTLE = 350

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`

function Way({ icon: Icon, label, onClick }: { icon: LucideIcon; label: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="flex shrink-0 items-center gap-1.5 rounded-md border border-line-strong px-2.5 py-1.5 text-sm text-muted transition-colors hover:bg-raised hover:text-text"
    >
      <Icon className="size-3.5" />
      {label}
    </button>
  )
}

export function AddClusterDialog({ start, onClose }: { start: AddStart; onClose: () => void }) {
  const failure = useKubeconfigs((s) => s.error)
  const busy = useKubeconfigs((s) => s.busy)
  const { pick, pickFolder, inspect, inspectContent, add, paste, openSources } =
    useKubeconfigs.getState()

  const [pasting, setPasting] = useState(start === 'paste')
  const [path, setPath] = useState('')
  const [content, setContent] = useState('')
  const [preview, setPreview] = useState<Preview | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [chosen, setChosen] = useState<Set<string>>(new Set())
  const [connect, setConnect] = useState(false)

  const browse = async (dialog: () => Promise<string>) => {
    const picked = await dialog()
    if (!picked) return
    setPasting(false)
    setPath(picked)
  }

  // The first-run buttons land here with the native dialog as their first step.
  const started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    if (start === 'file') void browse(pick)
    if (start === 'folder') void browse(pickFolder)
  }, [])

  const input = pasting ? content : path
  useEffect(() => {
    setPreview(null)
    setProblem(null)
    if (input.trim() === '') return

    let live = true
    const timer = setTimeout(() => {
      ;(pasting ? inspectContent(input) : inspect(input))
        .then((found) => {
          if (!live) return
          setPreview(found)
          setChosen(new Set(found.files.filter(addable).map((file) => file.path)))
        })
        .catch((error) => live && setProblem(reason(error)))
    }, SETTLE)

    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [input, pasting, inspect, inspectContent])

  const picked = preview?.files.filter((file) => chosen.has(file.path)) ?? []
  const count = addableCount(picked)

  const submit = async () => {
    const added = pasting ? await paste(content) : await add(picked.map((file) => file.path))
    if (!added) return

    onClose()
    if (added.length === 0) return

    const clusters = useClusters.getState()
    clusters.activate(added[0])
    notify({ tone: 'ok', title: `Added ${plural(added.length, 'cluster')}`, detail: added.join('\n') })
    if (connect) for (const id of added) void clusters.connect(id)
  }

  const toggle = (file: string) =>
    setChosen((current) => {
      const next = new Set(current)
      if (!next.delete(file)) next.add(file)
      return next
    })

  const error = problem ?? failure
  const found = preview?.files.reduce((total, file) => total + file.clusters.length, 0) ?? 0

  return (
    <Dialog title="Add clusters" onClose={onClose} wide>
      <div className="space-y-3 p-4">
        <div className="flex gap-2">
          <input
            autoFocus={!pasting}
            aria-label="Path to a kubeconfig file or folder"
            value={path}
            onFocus={() => setPasting(false)}
            onChange={(event) => setPath(event.target.value)}
            placeholder="Path to a kubeconfig file or folder"
            className="min-w-0 flex-1 rounded-md border border-line-strong bg-base px-2.5 py-1.5 font-mono text-sm text-text outline-none placeholder:font-sans placeholder:text-faint focus:border-accent/60"
          />
          <Way icon={FileSearch} label="File" onClick={() => void browse(pick)} />
          <Way icon={FolderOpen} label="Folder" onClick={() => void browse(pickFolder)} />
          <Way icon={ClipboardPaste} label="Paste YAML" onClick={() => setPasting(true)} />
        </div>

        {pasting && (
          <>
            <textarea
              autoFocus
              aria-label="Kubeconfig YAML"
              value={content}
              onChange={(event) => setContent(event.target.value)}
              spellCheck={false}
              placeholder={'apiVersion: v1\nkind: Config\nclusters:\n  - name: ...'}
              className="h-40 w-full resize-none rounded-md border border-line-strong bg-base px-2.5 py-2 font-mono text-xs leading-relaxed text-text outline-none placeholder:text-faint focus:border-accent/60"
            />
            <p className="text-xs text-faint">
              Nens saves this as a file of its own. Files you point at are read where they are and
              never changed.
            </p>
          </>
        )}

        {error && <ErrorText message={error} />}

        {preview && (
          <section className="space-y-2">
            <div className="flex items-baseline justify-between text-sm">
              <h3 className="font-semibold">
                {plural(found, 'cluster')} found
                {preview.files.length > 1 && ` in ${preview.files.length} files`}
              </h3>
              {preview.skipped > 0 && (
                <span className="text-xs text-faint">
                  {plural(preview.skipped, 'other file')} skipped
                </span>
              )}
            </div>
            <PreviewTable
              files={preview.files}
              chosen={chosen}
              onToggle={pasting ? undefined : toggle}
            />
          </section>
        )}
      </div>

      <div className="flex items-center gap-2 border-t border-line px-4 py-3">
        <button
          onClick={openSources}
          className="rounded text-sm font-medium text-accent hover:underline"
        >
          Manage sources
        </button>
        <label className="ml-auto flex items-center gap-2 pr-2 text-sm text-muted">
          <input
            type="checkbox"
            checked={connect}
            onChange={(event) => setConnect(event.target.checked)}
            className="size-3.5 accent-accent"
          />
          Connect after adding
        </label>
        <button
          onClick={onClose}
          className="rounded-md px-3 py-1.5 text-sm text-muted transition-colors hover:bg-raised hover:text-text"
        >
          Cancel
        </button>
        <button
          onClick={() => void submit()}
          disabled={count === 0 || busy}
          className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-base transition-opacity disabled:opacity-40"
        >
          {busy ? 'Adding…' : count > 0 ? `Add ${plural(count, 'cluster')}` : 'Add clusters'}
        </button>
      </div>
    </Dialog>
  )
}
