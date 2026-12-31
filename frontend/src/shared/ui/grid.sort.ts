import type { Column } from './DataGrid'

export type Sort = { key: string; dir: 'asc' | 'desc' }

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

/**
 * What the next click on a header does. A measure starts at its largest, because
 * that is what someone sorting by CPU is after; a name starts at A. The third
 * click gives the view its own order back.
 */
export function nextSort<T>(current: Sort | null, column: Column<T>): Sort | null {
  const first = column.sortValue ? 'desc' : 'asc'
  if (current?.key !== column.key) return { key: column.key, dir: first }
  if (current.dir === first) return { key: column.key, dir: first === 'asc' ? 'desc' : 'asc' }
  return null
}

/** Rows with no value stay at the bottom in both directions: unknown is not smallest. */
export function sortRows<T>(rows: T[], columns: Column<T>[], sort: Sort | null): T[] {
  const column = sort && columns.find((item) => item.key === sort.key)
  if (!column) return rows

  const sign = sort.dir === 'asc' ? 1 : -1
  const read = column.sortValue ?? column.text
  return rows
    .map((row) => ({ row, value: read(row) }))
    .sort((a, b) => {
      const missingA = a.value === undefined || a.value === '' || a.value === '—'
      const missingB = b.value === undefined || b.value === '' || b.value === '—'
      if (missingA || missingB) return Number(missingA) - Number(missingB)
      return typeof a.value === 'number' && typeof b.value === 'number'
        ? sign * (a.value - b.value)
        : sign * collator.compare(String(a.value), String(b.value))
    })
    .map((item) => item.row)
}
