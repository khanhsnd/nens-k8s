import '@xterm/xterm/css/xterm.css'
import { useEffect, useMemo, useState } from 'react'
import { listContainers } from '@/features/containers/container.api'
import { targetKey, type ContainerTarget } from '@/features/containers/container.types'
import type { ResourceRef } from '@/features/resources/resource.types'
import { startExec, startNodeShell } from './exec.api'
import { SHELLS } from './exec.types'
import { closeShell, openShell, useShells } from './terminal.store'
import { Choice, TerminalFrame } from './TerminalParts'
import { useXterm } from './useXterm'

const SHELL_OPTIONS = SHELLS.map((item) => [item.id, item.label] as const)

/** The first running app container is what a shell almost always wants. */
function defaultContainer(targets: ContainerTarget[]): string {
  const running = targets.find((item) => item.role === 'app' && item.state === 'running')
  return targetKey(running ?? targets.find((item) => item.role === 'app') ?? targets[0])
}

export function TerminalPanel({ target, node }: { target: ResourceRef; node?: string }) {
  const id = `shell:${target.uid}`
  const session = useShells((state) => state.sessions[id])
  const { host, term } = useXterm(id)

  const [targets, setTargets] = useState<ContainerTarget[] | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const [container, setContainer] = useState('')
  const [shell, setShell] = useState(SHELLS[0])
  const [attempt, setAttempt] = useState(0)

  useEffect(() => () => closeShell(id), [id])

  useEffect(() => {
    if (node) return

    let live = true
    setTargets(null)
    setFailed(null)

    listContainers(target)
      .then((found) => {
        if (!live) return
        setTargets(found)
        if (found.length > 0) setContainer(defaultContainer(found))
      })
      .catch((error) => live && setFailed(String(error)))

    return () => {
      live = false
    }
  }, [target, node])

  const chosen = useMemo(
    () => (targets ?? []).find((item) => targetKey(item) === container),
    [targets, container],
  )

  useEffect(() => {
    const terminal = term.current
    if (!terminal || (!node && !chosen)) return

    const opts = {
      command: node ? [] : shell.command,
      tty: true,
      cols: terminal.cols,
      rows: terminal.rows,
    }

    terminal.reset()
    void openShell({
      id,
      write: (bytes) => terminal.write(bytes),
      start: (token, sink) =>
        node
          ? startNodeShell(token, target.clusterId, node, opts, sink)
          : startExec(token, target.clusterId, chosen!, opts, sink),
    })
    terminal.focus()
    // `chosen` is rebuilt whenever the container list reloads; the key is what differs.
  }, [id, target.clusterId, node, container, shell, attempt])

  const containers = (targets ?? [])
    .filter((item) => item.role !== 'init')
    .map((item) => [targetKey(item), `${item.container} · ${item.state}`] as const)

  return (
    <TerminalFrame
      host={host}
      term={term}
      session={session}
      failed={failed}
      onReconnect={() => setAttempt((count) => count + 1)}
      location={
        node ? `nsenter on ${node}` : chosen ? `${chosen.pod}/${chosen.container}` : '—'
      }
      toolbar={
        <>
          {node ? (
            <span className="font-mono text-xs text-muted">node/{node}</span>
          ) : (
            <>
              <Choice
                value={container}
                options={containers}
                title="Container to attach to"
                onChange={setContainer}
              />
              <Choice
                value={shell.id}
                options={SHELL_OPTIONS}
                title="Shell to run"
                onChange={(id) => setShell(SHELLS.find((item) => item.id === id) ?? SHELLS[0])}
              />
            </>
          )}
        </>
      }
    />
  )
}
