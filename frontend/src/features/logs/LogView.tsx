import { useVirtualizer } from '@tanstack/react-virtual'
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from 'react'
import { useAppearance } from '@/features/settings/appearance.store'
import type { AnsiSpan } from '@/shared/lib/ansi'
import { cn } from '@/shared/lib/cn'
import type { LogBuffer } from './log.buffer'
import type { Span } from './log.search'
import type { LogLine } from './log.types'

// The starting guess only: both come out of the probe below, so the log follows
// whatever font size the appearance settings chose.
const LINE_HEIGHT = 19
const AT_BOTTOM = 40

const GUTTER = 7 // line-number column, in characters
const PADDING_X = 24 // px-3 on both sides
const GAP = 8 // gap-2 between the gutter and the message

const DANGER = /\b(error|fatal|panic|exception|crash)\b/i
const WARNING = /\b(warn|warning|deprecated|retry|retrying)\b/i

// The fallback for a line that carries no colour of its own: most container logs
// are plain text, and severity is the one thing worth reading off them.
function tone(text: string): string | undefined {
  if (DANGER.test(text)) return 'text-danger'
  if (WARNING.test(text)) return 'text-warn'
  return undefined
}

/**
 * The characters the message column fits and the height of one line, so a wrapped
 * row's height stays arithmetic. Both are measured rather than assumed: the font
 * family and size are settings.
 */
function useMetrics(view: RefObject<HTMLDivElement | null>) {
  const size = useAppearance((state) => state.size)
  const mono = useAppearance((state) => state.mono)
  const [metrics, setMetrics] = useState({ columns: 120, lineHeight: LINE_HEIGHT })

  useEffect(() => {
    const scroller = view.current
    if (!scroller) return

    // Fixed position keeps the probe out of the scroller's overflow while it
    // still inherits the font the log is rendered in.
    const probe = document.createElement('span')
    probe.style.cssText = 'position:fixed;top:0;left:0;visibility:hidden;white-space:pre'
    probe.textContent = '0'.repeat(100)
    scroller.appendChild(probe)

    const update = () => {
      const box = probe.getBoundingClientRect()
      const character = box.width / 100
      if (character <= 0) return

      const usable = scroller.clientWidth - PADDING_X - GAP - GUTTER * character
      setMetrics({
        columns: Math.max(20, Math.floor(usable / character)),
        lineHeight: box.height,
      })
    }

    update()
    const observer = new ResizeObserver(update)
    observer.observe(scroller)

    return () => {
      observer.disconnect()
      probe.remove()
    }
  }, [view, size, mono])

  return metrics
}

const printed = (line: LogLine) =>
  (line.label ? line.label.length + 1 : 0) + (line.time ? line.time.length + 1 : 0) + line.text.length

function decoration({ color, background, bold, dim, italic, underline }: AnsiSpan): CSSProperties {
  return {
    color,
    background,
    fontWeight: bold ? 600 : undefined,
    fontStyle: italic ? 'italic' : undefined,
    textDecoration: underline ? 'underline' : undefined,
    opacity: dim ? 0.65 : undefined,
  }
}

/**
 * Paints one line's ANSI colours and its search hits in a single pass. Both are
 * ranges over the same text and either can straddle the other, so the line is
 * cut at every boundary of both and each piece asks which range it falls in.
 * Neither list overlaps itself, which is what lets the two cursors only move
 * forwards.
 */
function Painted({ text, colors, marks }: { text: string; colors: AnsiSpan[]; marks: Span[] }) {
  if (colors.length === 0 && marks.length === 0) return text

  const cuts = new Set([0, text.length])
  for (const { start, end } of colors) {
    cuts.add(start)
    cuts.add(end)
  }
  for (const [start, end] of marks) {
    cuts.add(start)
    cuts.add(end)
  }
  const points = [...cuts].sort((a, b) => a - b)

  const parts: ReactNode[] = []
  let colour = 0
  let mark = 0

  for (let i = 0; i + 1 < points.length; i++) {
    const start = points[i]
    const end = points[i + 1]

    while (colour < colors.length && colors[colour].end <= start) colour++
    while (mark < marks.length && marks[mark][1] <= start) mark++

    const span = colors[colour]
    const style = span && span.start <= start ? decoration(span) : undefined
    const hit = mark < marks.length && marks[mark][0] <= start
    const chunk = text.slice(start, end)

    // A hit owns the colours of its piece — a match has to stand out against
    // whatever the line was already painted — but keeps its weight and slant.
    if (hit) {
      parts.push(
        <mark
          key={start}
          className="rounded-[2px] bg-warn/35 text-text"
          style={style && { ...style, color: undefined, background: undefined }}
        >
          {chunk}
        </mark>,
      )
    } else if (style) {
      parts.push(
        <span key={start} style={style}>
          {chunk}
        </span>,
      )
    } else {
      parts.push(chunk)
    }
  }
  return parts
}

export function LogView({
  buffer,
  version,
  wrap,
  follow,
  cursor,
  onLeaveFollow,
}: {
  buffer: LogBuffer
  version: number
  wrap: boolean
  follow: boolean
  cursor: number
  onLeaveFollow: () => void
}) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const previousTop = useRef(0)
  const { columns, lineHeight } = useMetrics(scrollRef)
  const count = buffer.size()

  // Keyed by the line, not by the row: trimming and filtering both renumber the
  // rows, and an index key would then hand a row the height of a different line.
  const itemKey = useCallback((index: number) => buffer.at(index)?.n ?? index, [buffer])

  const estimateSize = useCallback(
    (index: number) => {
      const line = buffer.at(index)
      if (!line || !wrap) return lineHeight
      return Math.max(1, Math.ceil(printed(line) / columns)) * lineHeight
    },
    [buffer, wrap, columns, lineHeight],
  )

  const virtualizer = useVirtualizer({
    count,
    getScrollElement: () => scrollRef.current,
    getItemKey: itemKey,
    estimateSize,
    // Lets the virtualizer notice the rows were renumbered and rebuild offsets.
    anchorTo: 'end',
    overscan: 24,
  })

  // A different width or line height invalidates every measured height.
  useEffect(() => {
    virtualizer.measure()
  }, [wrap, columns, lineHeight, virtualizer])

  // A full buffer stops growing, so following keys on the version, not the count.
  useEffect(() => {
    if (follow && count > 0) virtualizer.scrollToIndex(count - 1, { align: 'end' })
  }, [follow, count, version, virtualizer])

  useEffect(() => {
    if (cursor >= 0) virtualizer.scrollToIndex(buffer.rowOfMatch(cursor), { align: 'center' })
  }, [cursor, buffer, virtualizer])

  const active = cursor >= 0 ? buffer.rowOfMatch(cursor) : -1

  if (count === 0) {
    return (
      <div className="grid min-h-0 flex-1 place-items-center text-sm text-faint">
        No log lines yet
      </div>
    )
  }

  return (
    <div
      ref={scrollRef}
      onScroll={(event) => {
        const view = event.currentTarget
        // Only a user scrolls upwards; following and re-measuring only ever scroll down.
        const upwards = view.scrollTop < previousTop.current - 4
        previousTop.current = view.scrollTop

        const away = view.scrollHeight - view.scrollTop - view.clientHeight
        if (follow && upwards && away > AT_BOTTOM) onLeaveFollow()
      }}
      className={cn(
        'min-h-0 flex-1 select-text overflow-y-scroll font-mono text-xs leading-[1.65] [scrollbar-gutter:stable]',
        wrap ? 'overflow-x-hidden' : 'overflow-x-auto',
      )}
    >
      <div style={{ height: virtualizer.getTotalSize() }} className="relative">
        {virtualizer.getVirtualItems().map((item) => {
          const line = buffer.at(item.index)
          if (!line) return null

          return (
            <div
              key={item.key}
              data-index={item.index}
              ref={wrap ? virtualizer.measureElement : undefined}
              style={{ transform: `translateY(${item.start}px)` }}
              className={cn(
                'absolute left-0 top-0 flex gap-2 px-3',
                wrap ? 'w-full' : 'w-max min-w-full',
                item.index === active && 'bg-accent-dim',
              )}
            >
              <span
                style={{ width: `${GUTTER}ch` }}
                className="shrink-0 select-none text-right tabular-nums text-faint"
              >
                {line.n}
              </span>

              <span
                className={cn(
                  'min-w-0 flex-1',
                  wrap ? 'whitespace-pre-wrap break-all' : 'whitespace-pre',
                )}
              >
                {line.label && <span className="text-info">{line.label} </span>}
                {line.time && <span className="text-faint">{line.time} </span>}
                <span className={line.spans.length === 0 ? tone(line.text) : undefined}>
                  <Painted
                    text={line.text}
                    colors={line.spans}
                    marks={buffer.spansOf(line.text)}
                  />
                </span>
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}
