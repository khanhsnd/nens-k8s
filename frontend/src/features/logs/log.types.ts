import type { AnsiSpan } from '@/shared/lib/ansi'

export type LogOptions = {
  follow: boolean
  tailLines: number
  sinceSeconds: number
  timestamps: boolean
  previous: boolean
}

export type LogChunk = {
  token: string
  lines: string[] | null
  dropped: number
  done: boolean
  error?: string
}

export type LogLine = {
  n: number
  label: string
  time: string
  text: string
  /** Colour runs the line's ANSI codes asked for, offset into `text`. */
  spans: AnsiSpan[]
}

export type LogSearch = {
  query: string
  regex: boolean
  caseSensitive: boolean
  filter: boolean
}
