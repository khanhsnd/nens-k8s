import { AGE_COLUMN, NAME_COLUMN, NAMESPACE_COLUMN } from './common.columns'
import type { ResourceColumn } from './resource.types'

export const SECRET_COLUMNS: ResourceColumn[] = [
  NAME_COLUMN,
  NAMESPACE_COLUMN,
  {
    key: 'type',
    label: 'Type',
    min: 160,
    grow: 1,
    text: (row) => (row as any).type ?? 'Opaque',
  },
  {
    key: 'keys',
    label: 'Keys',
    min: 200,
    grow: 2,
    text: (row) => Object.keys(row.data ?? {}).join(', ') || '—',
  },
  {
    key: 'count',
    label: 'Count',
    min: 56,
    grow: 0.3,
    text: (row) => String(Object.keys(row.data ?? {}).length),
  },
  AGE_COLUMN,
]
