import { decodeText, encodeBase64 } from '@/shared/lib/base64'
import type { K8sObject } from './resource.types'

/**
 * One key of a ConfigMap or a Secret as the Data tab edits it. `value` is always
 * what goes on the wire — base64 when `encoded` — so a value nobody touched is
 * sent back byte for byte, binary included.
 */
export type DataEntry = {
  id: string
  key: string
  value: string
  /** The wire form is base64: every Secret value, a ConfigMap's `binaryData`. */
  encoded: boolean
  /** The map it was read from and is written back to. */
  field: string
}

type FieldSpec = { field: string; encoded: boolean }

let seq = 0
const nextId = () => `entry-${++seq}`

// eslint-disable-next-line no-control-regex
const CONTROL = /[\x00-\x08\x0b\x0e-\x1f\x7f]/

const KEY_PATTERN = /^[-._a-zA-Z0-9]+$/

/** Reads `data`-shaped maps off an object and turns an edited list back into a merge patch. */
export abstract class DataCodec {
  abstract readonly secret: boolean
  protected abstract readonly fields: FieldSpec[]

  read(object: K8sObject): DataEntry[] {
    return this.fields.flatMap(({ field, encoded }) =>
      Object.entries(((object as any)[field] ?? {}) as Record<string, string>)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, value]) => ({ id: nextId(), key, value: value ?? '', encoded, field })),
    )
  }

  /** A new key lands in the first field: `data` for both kinds. */
  blank(): DataEntry {
    const { field, encoded } = this.fields[0]
    return { id: nextId(), key: '', value: '', encoded, field }
  }

  /**
   * A JSON merge patch carrying every field in full, with `null` for each key
   * that was removed — forced apply cannot remove a key another manager owns.
   * The resourceVersion makes the API server refuse it if the object moved on.
   */
  patch(original: K8sObject, entries: DataEntry[]): Record<string, unknown> {
    const patch: Record<string, unknown> = {
      metadata: { resourceVersion: (original.metadata as any).resourceVersion },
    }

    for (const { field } of this.fields) {
      const before = ((original as any)[field] ?? {}) as Record<string, string>
      const after = entries.filter((entry) => entry.field === field)
      const map: Record<string, string | null> = {}

      for (const key of Object.keys(before)) map[key] = null
      for (const entry of after) map[entry.key] = entry.value

      if (Object.keys(map).length > 0) patch[field] = map
    }
    return patch
  }

  /** Why the list cannot be saved, per entry id — empty when it can. */
  validate(entries: DataEntry[]): Map<string, string> {
    const problems = new Map<string, string>()
    const seen = new Map<string, number>()
    for (const entry of entries) seen.set(entry.key, (seen.get(entry.key) ?? 0) + 1)

    for (const entry of entries) {
      if (entry.key === '') problems.set(entry.id, 'a key is required')
      else if (!KEY_PATTERN.test(entry.key))
        problems.set(entry.id, 'letters, digits, "-", "_" and "." only')
      else if ((seen.get(entry.key) ?? 0) > 1) problems.set(entry.id, 'this key is used twice')
      else if (entry.encoded && decodeText(entry.value) === null && !isBase64(entry.value))
        problems.set(entry.id, 'not valid base64')
    }
    return problems
  }
}

class ConfigMapCodec extends DataCodec {
  readonly secret = false
  protected readonly fields = [
    { field: 'data', encoded: false },
    { field: 'binaryData', encoded: true },
  ]
}

class SecretCodec extends DataCodec {
  readonly secret = true
  protected readonly fields = [{ field: 'data', encoded: true }]
}

export type DataKind = 'configmap' | 'secret'

const CODECS: Record<DataKind, DataCodec> = {
  configmap: new ConfigMapCodec(),
  secret: new SecretCodec(),
}

export const codecFor = (kind: DataKind): DataCodec => CODECS[kind]

function isBase64(value: string): boolean {
  try {
    atob(value)
    return true
  } catch {
    return false
  }
}

/**
 * How one entry is shown: the decoded text, or the base64 the API stores.
 * Binary content has no text form, so it is always shown as base64.
 */
export class EntryView {
  constructor(
    private readonly entry: DataEntry,
    readonly base64: boolean,
  ) {}

  /**
   * Null for a value that is not text — binary data only reads as base64. Valid
   * UTF-8 is not enough: an icon's header is all low bytes, and control
   * characters other than whitespace are what give binary away.
   */
  get text(): string | null {
    if (!this.entry.encoded) return this.entry.value
    const text = decodeText(this.entry.value)
    return text === null || CONTROL.test(text) ? null : text
  }

  get binary(): boolean {
    return this.entry.encoded && this.text === null
  }

  /** Whether the toggle means anything: a plain ConfigMap value has no base64 form. */
  get switchable(): boolean {
    return this.entry.encoded && !this.binary
  }

  get shown(): string {
    if (!this.entry.encoded) return this.entry.value
    return this.base64 || this.binary ? this.entry.value : (this.text ?? '')
  }

  /** The wire value an edit of the shown text produces. */
  accept(shown: string): string {
    if (!this.entry.encoded) return shown
    return this.base64 || this.binary ? shown.trim() : encodeBase64(shown)
  }

  get size(): number {
    if (!this.entry.encoded) return new TextEncoder().encode(this.entry.value).length
    const padding = this.entry.value.match(/=*$/)?.[0].length ?? 0
    return Math.max(0, Math.floor((this.entry.value.length * 3) / 4) - padding)
  }
}
