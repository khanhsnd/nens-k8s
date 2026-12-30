import type { Terminal } from '@xterm/xterm'
import { Copy, Eraser, RefreshCw } from 'lucide-react'
import { useCallback, useState, type ReactNode, type RefObject } from 'react'
import { copyText, readText } from '@/shared/lib/clipboard'
import { ContextMenu } from '@/shared/ui/ContextMenu'
import { IconButton } from '@/shared/ui/IconButton'
import type { ExecSession } from './terminal.store'

export function Choice({
  value,
  options,
  title,
  onChange,
}: {
  value: string
  options: ReadonlyArray<readonly [string, string]>
  title: string
  onChange: (value: string) => void
}) {
  return (
    <select
      value={value}
      title={title}
      onChange={(event) => onChange(event.target.value)}
      className="max-w-56 rounded border border-line bg-base px-1.5 py-1 text-xs text-muted outline-none transition-colors hover:text-text focus:border-accent/60"
    >
      {options.map(([option, label]) => (
        <option key={option} value={option}>
          {label}
        </option>
      ))}
    </select>
  )
}

function Action({
  icon: Icon,
  title,
  onClick,
}: {
  icon: typeof Copy
  title: string
  onClick: () => void
}) {
  return (
    <IconButton
      label={title}
      onClick={onClick}
      className="grid size-6 shrink-0 place-items-center rounded text-muted transition-colors hover:bg-raised hover:text-text"
    >
      <Icon className="size-3.5" />
    </IconButton>
  )
}

/** The frame every terminal shares: a toolbar, the xterm host and a status line. */
export function TerminalFrame({
  toolbar,
  host,
  term,
  session,
  location,
  failed,
  onReconnect,
}: {
  toolbar: ReactNode
  host: RefObject<HTMLDivElement | null>
  term: RefObject<Terminal | null>
  session: ExecSession | undefined
  /** What the shell runs in, shown at the bottom left. */
  location: string
  failed?: string | null
  onReconnect: () => void
}) {
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  const closeMenu = useCallback(() => setMenu(null), [])

  const copy = () => void copyText(term.current?.getSelection() ?? '')
  const paste = async () => {
    const text = await readText()
    term.current?.paste(text)
    term.current?.focus()
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-base">
      <div className="flex shrink-0 items-center gap-1 border-b border-line px-2 py-1.5">
        {toolbar}

        <span className="ml-auto flex items-center gap-1">
          <Action icon={RefreshCw} title="Reconnect" onClick={onReconnect} />
          <Action icon={Eraser} title="Clear the screen" onClick={() => term.current?.clear()} />
          <Action icon={Copy} title="Copy the selection" onClick={copy} />
        </span>
      </div>

      {failed && (
        <div className="shrink-0 select-text border-b border-line bg-raised px-3 py-1.5 font-mono text-xs text-danger">
          {failed}
        </div>
      )}

      <div
        ref={host}
        onContextMenu={(event) => {
          event.preventDefault()
          setMenu({ x: event.clientX, y: event.clientY })
        }}
        className="min-h-0 flex-1 overflow-hidden px-2 py-1"
      />
      {menu && (
        <ContextMenu
          at={menu}
          actions={[
            { label: 'Copy', disabled: !term.current?.hasSelection(), onSelect: copy },
            { label: 'Paste', onSelect: () => void paste() },
          ]}
          onClose={closeMenu}
        />
      )}

      <div className="flex shrink-0 items-center gap-3 border-t border-line bg-surface px-3 py-1 text-xs text-faint">
        <span className="truncate font-mono">{location}</span>
        {session?.error && <span className="select-text truncate text-danger">{session.error}</span>}
        <span className="ml-auto shrink-0">
          {session?.status === 'live'
            ? 'attached'
            : session?.status === 'starting'
              ? 'attaching…'
              : 'session closed'}
        </span>
      </div>
    </div>
  )
}
