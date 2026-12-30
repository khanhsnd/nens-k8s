import { Copy, Eye, EyeOff, Plus, RotateCcw, Save, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { copyText } from '@/shared/lib/clipboard'
import { cn } from '@/shared/lib/cn'
import { bytes } from '@/shared/lib/format'
import { Pill } from '@/shared/ui/Badge'
import { ErrorText } from '@/shared/ui/ErrorText'
import { IconButton } from '@/shared/ui/IconButton'
import { codecFor, EntryView, type DataEntry, type DataKind } from './data.codec'
import { useEditorGuard } from './editor.store'
import { getObject, patchObject } from './object.api'
import type { K8sObject, ResourceRef } from './resource.types'

const HIDDEN = '•'.repeat(16)
/** Past this a value scrolls inside its box instead of pushing the next key away. */
const MAX_HEIGHT = 320

const signature = (entries: DataEntry[]) =>
  JSON.stringify(entries.map(({ key, value, field }) => [key, value, field]))

/**
 * A textarea as tall as its content, up to a cap, so a one-liner is one line.
 * Measured rather than counted from newlines: a long connection string wraps.
 */
function ValueArea({
  value,
  onChange,
  invalid,
}: {
  value: string
  onChange: (value: string) => void
  invalid: boolean
}) {
  const area = useRef<HTMLTextAreaElement>(null)

  useLayoutEffect(() => {
    const node = area.current
    if (!node) return
    node.style.height = 'auto'
    node.style.height = `${Math.min(MAX_HEIGHT, node.scrollHeight + 2)}px`
  }, [value])

  return (
    <textarea
      ref={area}
      value={value}
      rows={1}
      spellCheck={false}
      onChange={(event) => onChange(event.target.value)}
      className={cn(
        'block w-full resize-y break-all rounded-md border bg-base px-2 py-1.5 font-mono text-sm text-text outline-none transition-colors',
        'focus:border-accent',
        invalid ? 'border-danger/60' : 'border-line',
      )}
    />
  )
}

function ModeSwitch({ base64, onChange }: { base64: boolean; onChange: (base64: boolean) => void }) {
  const option = (active: boolean, label: string, next: boolean) => (
    <button
      onClick={() => onChange(next)}
      className={cn(
        'px-1.5 py-0.5 transition-colors',
        active ? 'bg-raised text-text' : 'text-faint hover:text-muted',
      )}
    >
      {label}
    </button>
  )
  return (
    <div
      title="Show the decoded text, or the base64 the API stores"
      className="flex overflow-hidden rounded border border-line text-2xs"
    >
      {option(!base64, 'Text', false)}
      {option(base64, 'Base64', true)}
    </div>
  )
}

function RowButton({
  title,
  onClick,
  danger,
  children,
}: {
  title: string
  onClick: () => void
  danger?: boolean
  children: React.ReactNode
}) {
  return (
    <IconButton
      label={title}
      onClick={onClick}
      className={cn(
        'grid size-6 shrink-0 place-items-center rounded text-faint transition-colors hover:bg-raised',
        danger ? 'hover:text-danger' : 'hover:text-accent',
      )}
    >
      {children}
    </IconButton>
  )
}

function EntryCard({
  entry,
  secret,
  revealAll,
  problem,
  onChange,
  onRemove,
}: {
  entry: DataEntry
  secret: boolean
  revealAll: boolean
  problem?: string
  onChange: (entry: DataEntry) => void
  onRemove: () => void
}) {
  const [base64, setBase64] = useState(false)
  const [revealed, setRevealed] = useState(entry.key === '')
  const view = new EntryView(entry, base64)
  const hidden = secret && !revealed && !revealAll

  return (
    <li className="space-y-1.5 rounded-lg border border-line bg-surface p-2.5">
      <div className="flex items-center gap-1.5">
        <input
          value={entry.key}
          placeholder="key"
          spellCheck={false}
          onChange={(event) => onChange({ ...entry, key: event.target.value })}
          className={cn(
            'min-w-0 flex-1 rounded-md border bg-transparent px-1.5 py-0.5 font-mono text-sm font-medium text-text outline-none transition-colors',
            'hover:border-line focus:border-accent',
            problem ? 'border-danger/60' : 'border-transparent',
          )}
        />

        {view.binary && <Pill tone="info">binary</Pill>}
        {entry.field === 'binaryData' && !view.binary && <Pill tone="info">binaryData</Pill>}
        <span className="shrink-0 text-2xs text-faint">{bytes(view.size)}</span>

        {view.switchable && !hidden && <ModeSwitch base64={base64} onChange={setBase64} />}
        {secret && (
          <RowButton
            title={hidden ? 'Reveal this value' : 'Hide this value'}
            onClick={() => setRevealed(hidden)}
          >
            {hidden ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}
          </RowButton>
        )}
        <RowButton title="Copy the value as shown" onClick={() => void copyText(view.shown)}>
          <Copy className="size-3.5" />
        </RowButton>
        <RowButton title="Remove this key" onClick={onRemove} danger>
          <Trash2 className="size-3.5" />
        </RowButton>
      </div>

      {hidden ? (
        <button
          onClick={() => setRevealed(true)}
          title="Reveal this value"
          className="block w-full rounded-md border border-line bg-base px-2 py-1.5 text-left font-mono text-sm text-faint transition-colors hover:border-accent"
        >
          {HIDDEN}
        </button>
      ) : (
        <ValueArea
          value={view.shown}
          invalid={Boolean(problem)}
          onChange={(shown) => onChange({ ...entry, value: view.accept(shown) })}
        />
      )}

      {problem && <ErrorText message={`${entry.key || 'This entry'}: ${problem}`} />}
    </li>
  )
}

/**
 * The ConfigMap/Secret editor: one card per key, Secret values masked until
 * revealed, each encoded value readable as text or as the base64 it is stored as.
 * Saving is a merge patch of the data maps only, so a removed key really goes.
 */
export function ObjectData({ target, kind }: { target: ResourceRef; kind: DataKind }) {
  const codec = codecFor(kind)
  const setDirty = useEditorGuard((s) => s.setDirty)
  const [original, setOriginal] = useState<K8sObject | null>(null)
  const [entries, setEntries] = useState<DataEntry[]>([])
  const [saved, setSaved] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(true)
  const [revealAll, setRevealAll] = useState(false)
  const listEnd = useRef<HTMLDivElement>(null)

  const adopt = useCallback(
    (object: K8sObject) => {
      const next = codec.read(object)
      setOriginal(object)
      setEntries(next)
      setSaved(signature(next))
    },
    [codec],
  )

  const load = useCallback(async () => {
    setBusy(true)
    setError(null)
    try {
      adopt(await getObject(target))
    } catch (failure) {
      setError(String(failure))
    } finally {
      setBusy(false)
    }
  }, [target, adopt])

  const problems = useMemo(() => codec.validate(entries), [codec, entries])
  const dirty = signature(entries) !== saved

  const save = useCallback(async () => {
    if (!original || problems.size > 0) return
    setBusy(true)
    setError(null)
    try {
      adopt(await patchObject(target, codec.patch(original, entries)))
    } catch (failure) {
      setError(String(failure))
    } finally {
      setBusy(false)
    }
  }, [original, problems, target, codec, entries, adopt])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    setDirty(dirty)
  }, [dirty, setDirty])

  useEffect(() => () => setDirty(false), [setDirty])

  const update = (next: DataEntry) =>
    setEntries((list) => list.map((entry) => (entry.id === next.id ? next : entry)))

  const add = () => {
    setEntries((list) => [...list, codec.blank()])
    requestAnimationFrame(() => listEnd.current?.scrollIntoView({ block: 'end' }))
  }

  const type = (original as any)?.type as string | undefined

  return (
    <div
      className="flex min-h-0 flex-1 flex-col"
      onKeyDown={(event) => {
        if ((event.ctrlKey || event.metaKey) && event.key === 's') {
          event.preventDefault()
          void save()
        }
      }}
    >
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-line px-2 text-xs">
        <span className={dirty ? 'text-warn' : 'text-faint'}>
          {dirty ? 'unsaved changes' : `${entries.length} keys · in sync`}
        </span>

        {codec.secret && (
          <button
            onClick={() => setRevealAll(!revealAll)}
            title={revealAll ? 'Mask every value' : 'Reveal every value'}
            className="ml-auto flex items-center gap-1.5 rounded-md px-2 py-1 text-muted transition-colors hover:bg-raised hover:text-text"
          >
            {revealAll ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
            {revealAll ? 'Hide all' : 'Reveal all'}
          </button>
        )}
        <button
          onClick={() => void load()}
          disabled={busy}
          title="Reload from the cluster"
          className={cn(
            'flex items-center gap-1.5 rounded-md px-2 py-1 text-muted transition-colors hover:bg-raised hover:text-text disabled:opacity-40',
            !codec.secret && 'ml-auto',
          )}
        >
          <RotateCcw className="size-3.5" />
          Reload
        </button>
        <button
          onClick={() => void save()}
          disabled={busy || !dirty || problems.size > 0}
          title="Save the data (Ctrl+S)"
          className="flex items-center gap-1.5 rounded-md bg-accent px-2 py-1 font-medium text-base transition-opacity disabled:opacity-40"
        >
          <Save className="size-3.5" />
          Save
        </button>
      </div>

      {error && (
        <div className="shrink-0 border-b border-line bg-raised px-3 py-2">
          <ErrorText message={error} className="font-mono" />
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {type && (
          <div className="mb-3 flex items-center gap-2 text-sm">
            <span className="font-medium text-muted">Type</span>
            <span className="font-mono text-text">{type}</span>
          </div>
        )}

        {entries.length === 0 && !busy && (
          <p className="py-6 text-center text-sm text-faint">No data — add a key to start.</p>
        )}

        <ul className="space-y-2">
          {entries.map((entry) => (
            <EntryCard
              key={entry.id}
              entry={entry}
              secret={codec.secret}
              revealAll={revealAll}
              problem={problems.get(entry.id)}
              onChange={update}
              onRemove={() => setEntries((list) => list.filter((item) => item.id !== entry.id))}
            />
          ))}
        </ul>

        <button
          onClick={add}
          className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-line py-2 text-sm text-muted transition-colors hover:border-accent hover:text-accent"
        >
          <Plus className="size-3.5" />
          Add key
        </button>
        <div ref={listEnd} />
      </div>
    </div>
  )
}
