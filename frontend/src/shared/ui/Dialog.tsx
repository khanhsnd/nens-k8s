import { X } from 'lucide-react'
import { useEffect, useId, useRef, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react'
import { cn } from '@/shared/lib/cn'
import { IconButton } from './IconButton'

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

export function Dialog({
  title,
  onClose,
  wide,
  children,
}: {
  title: string
  onClose: () => void
  wide?: boolean
  children: ReactNode
}) {
  const heading = useId()
  const panel = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  // Focus moves in and comes back, or the keyboard is left behind the backdrop.
  // The panel itself takes it unless a field asked with `autoFocus`.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    if (!panel.current?.contains(before)) panel.current?.focus()
    return () => before?.focus?.()
  }, [])

  const keepInside = (event: ReactKeyboardEvent) => {
    if (event.key !== 'Tab' || event.defaultPrevented || !panel.current) return

    const stops = [...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)]
    const first = stops[0]
    const last = stops[stops.length - 1]
    const at = document.activeElement
    if (event.shiftKey && (at === first || at === panel.current)) {
      event.preventDefault()
      last?.focus()
    } else if (!event.shiftKey && at === last) {
      event.preventDefault()
      first?.focus()
    }
  }

  return (
    <div
      onMouseDown={onClose}
      className="fixed inset-0 z-50 grid place-items-start justify-center bg-black/50 pt-[10vh]"
    >
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={heading}
        tabIndex={-1}
        onKeyDown={keepInside}
        onMouseDown={(event) => event.stopPropagation()}
        className={cn(
          'flex max-h-[80vh] flex-col overflow-hidden rounded-xl border border-line-strong bg-overlay shadow-2xl outline-none',
          wide ? 'w-[720px]' : 'w-[580px]',
        )}
      >
        <div className="flex shrink-0 items-center border-b border-line py-2 pl-4 pr-2">
          <h2 id={heading} className="mr-auto truncate text-md font-semibold">
            {title}
          </h2>
          <IconButton
            label="Close"
            onClick={onClose}
            className="grid size-7 shrink-0 place-items-center rounded-md text-muted transition-colors hover:bg-raised hover:text-text"
          >
            <X className="size-4" />
          </IconButton>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
      </div>
    </div>
  )
}
