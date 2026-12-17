import '@xterm/xterm/css/xterm.css'
import { useEffect, useState } from 'react'
import { startLocalShell } from './exec.api'
import { closeShell, openShell, useShells } from './terminal.store'
import { TerminalFrame } from './TerminalParts'
import { useXterm } from './useXterm'

/**
 * A shell on this machine whose KUBECONFIG holds only `clusterId`, so `kubectl`,
 * `helm` and `k9s` typed here act on the cluster the terminal was opened for —
 * whatever the user's own current-context says.
 */
export function LocalTerminalPanel({ id, clusterId }: { id: string; clusterId: string }) {
  const session = useShells((state) => state.sessions[id])
  const { host, term } = useXterm(id)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => () => closeShell(id), [id])

  useEffect(() => {
    const terminal = term.current
    if (!terminal) return

    const opts = { command: [], tty: true, cols: terminal.cols, rows: terminal.rows }

    terminal.reset()
    void openShell({
      id,
      write: (bytes) => terminal.write(bytes),
      start: (token, sink) => startLocalShell(token, clusterId, opts, sink),
    })
    terminal.focus()
  }, [id, clusterId, attempt, term])

  return (
    <TerminalFrame
      host={host}
      term={term}
      session={session}
      onReconnect={() => setAttempt((count) => count + 1)}
      location={`local shell · KUBECONFIG → ${clusterId}`}
      toolbar={<span className="font-mono text-xs text-muted">context/{clusterId}</span>}
    />
  )
}
