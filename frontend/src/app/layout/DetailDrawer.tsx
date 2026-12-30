import { X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useEditorGuard } from '@/features/resources/editor.store'
import type { Kind } from '@/features/resources/kinds'
import { refOf } from '@/features/resources/object.api'
import { ObjectActions } from '@/features/resources/ObjectActions'
import { ObjectData } from '@/features/resources/ObjectData'
import { ObjectEvents } from '@/features/resources/ObjectEvents'
import { ObjectOverview } from '@/features/resources/ObjectOverview'
import { ObjectYaml } from '@/features/resources/ObjectYaml'
import type { K8sObject } from '@/features/resources/resource.types'
import { cn } from '@/shared/lib/cn'
import { IconButton } from '@/shared/ui/IconButton'
import { usePanelSize } from '@/shared/ui/panel.size'
import { Resizer } from '@/shared/ui/Resizer'

type Tab = 'Overview' | 'Data' | 'YAML' | 'Events'

/** A kind that holds data opens on its form; everything else on the Overview. */
const tabsOf = (kind: Kind): Tab[] =>
  kind.data ? ['Data', 'Overview', 'YAML', 'Events'] : ['Overview', 'YAML', 'Events']

export function DetailDrawer({
  object,
  kind,
  clusterId,
  onClose,
}: {
  object: K8sObject
  kind: Kind
  clusterId: string
  onClose: () => void
}) {
  const guard = useEditorGuard((s) => s.guard)
  const tabs = tabsOf(kind)
  const [chosen, setTab] = useState<Tab>(tabs[0])
  // The drawer outlives a change of kind, so a tab the new kind lacks falls back.
  const tab = tabs.includes(chosen) ? chosen : tabs[0]
  const [width, setWidth] = usePanelSize('drawer', { initial: 460, min: 360, max: 1100 })

  const warnings = kind.warnings?.(object) ?? []

  const uid = object.metadata.uid
  const target = useMemo(() => refOf(clusterId, kind, object), [clusterId, kind, uid])

  // `select-text` undoes the app-wide `user-select: none`: everything in the
  // drawer is a value someone wants to drag over and copy with Ctrl+C.
  return (
    <aside
      style={{ width }}
      className="relative flex max-w-[70vw] shrink-0 select-text flex-col border-l border-line bg-surface"
    >
      <Resizer edge="left" onResize={setWidth} />

      <div className="flex h-12 shrink-0 items-center gap-1 border-b border-line px-4">
        <span className="mr-auto truncate text-md font-semibold">{object.metadata.name}</span>

        <IconButton
          onClick={() => guard(onClose)}
          label="Close"
          className="grid size-7 place-items-center rounded-md text-muted transition-colors hover:bg-raised hover:text-text"
        >
          <X className="size-4" />
        </IconButton>
      </div>

      <div className="flex shrink-0 items-center gap-1.5 px-4 pt-2.5">
        <ObjectActions target={target} object={object} kind={kind} onDeleted={onClose} />
      </div>

      {warnings.length > 0 && (
        <ul className="mx-4 mt-2.5 shrink-0 space-y-0.5 rounded-md bg-danger/10 px-3 py-2 text-sm text-danger">
          {warnings.map((warning) => (
            <li key={warning} className="break-words">
              {warning}
            </li>
          ))}
        </ul>
      )}

      <div className="mt-1 flex shrink-0 gap-1 border-b border-line px-2">
        {tabs.map((item) => (
          <button
            key={item}
            onClick={() => guard(() => setTab(item))}
            className={cn(
              'relative px-2.5 py-2 text-sm transition-colors',
              tab === item ? 'text-accent' : 'text-muted hover:text-text',
            )}
          >
            {item}
            {tab === item && (
              <span className="absolute inset-x-1 -bottom-px h-0.5 rounded bg-accent" />
            )}
          </button>
        ))}
      </div>

      <div className="flex min-h-0 flex-1 flex-col">
        {tab === 'Overview' && <ObjectOverview object={object} kind={kind} target={target} />}
        {tab === 'Data' && kind.data && <ObjectData target={target} kind={kind.data} />}
        {tab === 'YAML' && <ObjectYaml target={target} />}
        {tab === 'Events' && <ObjectEvents target={target} />}
      </div>
    </aside>
  )
}
