export type ExecOptions = {
  command: string[]
  tty: boolean
  cols: number
  rows: number
}

export type ExecChunk = {
  token: string
  data: string
  done: boolean
  error?: string
}

export type Shell = {
  id: string
  label: string
  command: string[]
}

/** The first is the default. Many images (Alpine, busybox) ship no bash, so it falls back to sh. */
export const SHELLS: Shell[] = [
  {
    id: 'bash',
    label: 'bash (or sh)',
    command: ['sh', '-c', 'command -v bash >/dev/null 2>&1 && exec bash; exec sh'],
  },
  { id: 'sh', label: 'sh', command: ['sh'] },
  { id: 'ash', label: 'ash', command: ['ash'] },
  { id: 'zsh', label: 'zsh', command: ['zsh'] },
]
