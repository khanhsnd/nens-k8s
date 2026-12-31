import { FitAddon } from '@xterm/addon-fit'
import { Terminal, type ITheme } from '@xterm/xterm'
import { useEffect, useRef, type RefObject } from 'react'
import { useAppearance } from '@/features/settings/appearance.store'
import { useTheme } from '@/features/theme/theme.store'
import { resizeShell, sendInput } from './terminal.store'

const SCROLLBACK = 5000
const WINDOWS = /Win/.test(navigator.userAgent)

/** Ctrl+V as Windows means it. Elsewhere it stays the shell's own quoted-insert. */
function isPaste(event: KeyboardEvent): boolean {
  return (
    WINDOWS &&
    event.code === 'KeyV' &&
    event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey &&
    !event.metaKey
  )
}

function token(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim()
}

function terminalTheme(): ITheme {
  return {
    background: token('--color-base'),
    foreground: token('--color-text'),
    cursor: token('--color-accent'),
    cursorAccent: token('--color-base'),
    selectionBackground: token('--color-accent-dim'),
    black: token('--color-faint'),
    red: token('--color-danger'),
    green: token('--color-ok'),
    yellow: token('--color-warn'),
    blue: token('--color-accent'),
    magenta: token('--color-info'),
    cyan: token('--color-info'),
    white: token('--color-muted'),
    brightBlack: token('--color-faint'),
    brightRed: token('--color-danger'),
    brightGreen: token('--color-ok'),
    brightYellow: token('--color-warn'),
    brightBlue: token('--color-accent'),
    brightMagenta: token('--color-info'),
    brightCyan: token('--color-info'),
    brightWhite: token('--color-text'),
  }
}

/**
 * One xterm bound to the shell session `id`: keystrokes and resizes go to that
 * session, and the theme and appearance settings follow the app's. Every
 * terminal panel — pod, node or local — mounts it the same way.
 */
export function useXterm(id: string): {
  host: RefObject<HTMLDivElement | null>
  term: RefObject<Terminal | null>
} {
  const theme = useTheme((state) => state.theme)
  const fontSize = useAppearance((state) => state.size)
  const monoFont = useAppearance((state) => state.mono)
  const sansFont = useAppearance((state) => state.sans)

  const host = useRef<HTMLDivElement>(null)
  const term = useRef<Terminal | null>(null)
  const fitter = useRef<FitAddon | null>(null)

  useEffect(() => {
    const terminal = new Terminal({
      allowProposedApi: true,
      cursorBlink: true,
      fontFamily: token('--font-mono') || 'monospace',
      fontSize: useAppearance.getState().size,
      lineHeight: 1.2,
      scrollback: SCROLLBACK,
      theme: terminalTheme(),
    })
    const fit = new FitAddon()
    fitter.current = fit
    terminal.loadAddon(fit)
    terminal.open(host.current!)
    // xterm would send ^V and cancel the event; left alone, the webview fires the
    // paste event xterm already handles.
    terminal.attachCustomKeyEventHandler((event) => !isPaste(event))
    terminal.onData((data) => sendInput(id, data))
    term.current = terminal

    const resize = () => {
      fit.fit()
      resizeShell(id, terminal.cols, terminal.rows)
    }
    resize()

    const observer = new ResizeObserver(resize)
    observer.observe(host.current!)

    return () => {
      observer.disconnect()
      terminal.dispose()
      term.current = null
    }
  }, [id])

  useEffect(() => {
    if (term.current) term.current.options.theme = terminalTheme()
  }, [theme])

  // xterm paints its own cells, so the appearance settings have to be handed to it.
  useEffect(() => {
    const terminal = term.current
    if (!terminal) return

    terminal.options.fontFamily = token('--font-mono') || 'monospace'
    terminal.options.fontSize = fontSize
    fitter.current?.fit()
    resizeShell(id, terminal.cols, terminal.rows)
  }, [id, fontSize, monoFont, sansFont])

  return { host, term }
}
