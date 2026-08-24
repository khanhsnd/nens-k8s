const ESC = String.fromCharCode(27)

// CSI sequences — colours and cursor moves, which is all a log line ever carries.
const CSI = new RegExp(`${ESC}\\[([0-9;]*)m|${ESC}\\[[0-9;?]*[ -/]*[@-~]`, 'g')

/** One run of styled text, offset into the plain text `parseAnsi` returns. */
export type AnsiSpan = {
  start: number
  end: number
  color?: string
  background?: string
  bold?: boolean
  dim?: boolean
  italic?: boolean
  underline?: boolean
}

type Style = Omit<AnsiSpan, 'start' | 'end'>

// The 16 terminal colours resolve to theme tokens rather than fixed hexes: the
// same log has to stay readable on the light background and the dark one, and a
// terminal's own palette is what makes `\e[30m` legible in either.
const NAMES = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white'] as const

const basic = (index: number) => `var(--color-ansi-${NAMES[index & 7]}${index > 7 ? '-bright' : ''})`

/**
 * xterm's 256-colour cube and greyscale ramp. Only the first 16 entries are
 * theme-aware; past that a code is asking for one exact colour, so it gets it.
 */
function extended(code: number): string {
  if (code < 16) return basic(code)
  if (code >= 232) return grey(8 + (code - 232) * 10)

  const n = code - 16
  const step = (v: number) => (v === 0 ? 0 : 55 + v * 40)
  return rgb(step(Math.floor(n / 36) % 6), step(Math.floor(n / 6) % 6), step(n % 6))
}

const grey = (v: number) => rgb(v, v, v)
const rgb = (r: number, g: number, b: number) => `rgb(${r} ${g} ${b})`

/**
 * Applies one SGR sequence to `style`, returning where the parameter list was
 * consumed to — the extended-colour forms swallow their own arguments.
 */
function sgr(style: Style, codes: number[], at: number): number {
  const code = codes[at]

  if (code === 0) {
    for (const key of Object.keys(style) as (keyof Style)[]) delete style[key]
  } else if (code === 1) style.bold = true
  else if (code === 2) style.dim = true
  else if (code === 3) style.italic = true
  else if (code === 4) style.underline = true
  else if (code === 22) {
    delete style.bold
    delete style.dim
  } else if (code === 23) delete style.italic
  else if (code === 24) delete style.underline
  else if (code >= 30 && code <= 37) style.color = basic(code - 30)
  else if (code === 39) delete style.color
  else if (code >= 90 && code <= 97) style.color = basic(code - 90 + 8)
  else if (code >= 40 && code <= 47) style.background = basic(code - 40)
  else if (code === 49) delete style.background
  else if (code >= 100 && code <= 107) style.background = basic(code - 100 + 8)
  else if (code === 38 || code === 48) {
    const key = code === 38 ? 'color' : 'background'
    if (codes[at + 1] === 5) {
      style[key] = extended(codes[at + 2] ?? 0)
      return at + 2
    }
    if (codes[at + 1] === 2) {
      style[key] = rgb(codes[at + 2] ?? 0, codes[at + 3] ?? 0, codes[at + 4] ?? 0)
      return at + 4
    }
  }
  return at
}

const styled = (style: Style) => Object.keys(style).length > 0

/**
 * Splits a raw log line into the text a reader sees and the runs of colour the
 * escape codes asked for. Offsets index the returned text, so search, wrapping
 * arithmetic and copy all work on the plain string.
 */
export function parseAnsi(raw: string): { text: string; spans: AnsiSpan[] } {
  if (!raw.includes(ESC)) return { text: raw, spans: [] }

  const spans: AnsiSpan[] = []
  const style: Style = {}
  let text = ''
  let read = 0

  CSI.lastIndex = 0
  for (let hit = CSI.exec(raw); hit; hit = CSI.exec(raw)) {
    const run = raw.slice(read, hit.index)
    if (run !== '' && styled(style)) {
      spans.push({ start: text.length, end: text.length + run.length, ...style })
    }
    text += run
    read = hit.index + hit[0].length

    // hit[1] is undefined for the cursor moves, which only need dropping.
    if (hit[1] !== undefined) {
      const codes = hit[1] === '' ? [0] : hit[1].split(';').map((code) => Number(code) || 0)
      for (let at = 0; at < codes.length; at++) at = sgr(style, codes, at)
    }
  }

  const tail = raw.slice(read)
  if (tail !== '' && styled(style)) {
    spans.push({ start: text.length, end: text.length + tail.length, ...style })
  }
  return { text: text + tail, spans }
}
