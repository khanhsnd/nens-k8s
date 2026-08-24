import { BrowserOpenURL } from '@bindings/runtime/runtime'
import { AGE_COLUMN, NAME_COLUMN, NAMESPACE_COLUMN } from './common.columns'
import type { K8sObject, ResourceColumn } from './resource.types'

type Rule = { host?: string; http?: { paths?: Array<{ path?: string }> } }

const rules = (ingress: K8sObject): Rule[] => ingress.spec?.rules ?? []

/** TLS is what decides the scheme, the same way `kubectl describe` reports it. */
function secured(ingress: K8sObject, host: string): boolean {
  return (ingress.spec?.tls ?? []).some((tls: any) =>
    (tls.hosts ?? []).some((name: string) => name === host || wildcard(name, host)),
  )
}

const wildcard = (pattern: string, host: string) =>
  pattern.startsWith('*.') && host.endsWith(pattern.slice(1))

/**
 * Every address the ingress answers on, as a URL. A rule with no host matches any
 * name pointed at the controller, so it can only be reported by its path.
 */
export function urls(ingress: K8sObject): string[] {
  const out: string[] = []

  for (const rule of rules(ingress)) {
    const paths = rule.http?.paths ?? [{}]
    for (const { path } of paths) {
      const tail = path && path !== '/' ? path : ''
      out.push(rule.host ? `${secured(ingress, rule.host) ? 'https' : 'http'}://${rule.host}${tail}` : tail || '/')
    }
  }
  return [...new Set(out)]
}

function address(ingress: K8sObject): string {
  const entries = (ingress.status?.loadBalancer?.ingress ?? []).map(
    (entry: any) => entry.ip ?? entry.hostname,
  )
  return entries.filter(Boolean).join(', ') || '—'
}

function ports(ingress: K8sObject): string {
  return (ingress.spec?.tls ?? []).length > 0 ? '80, 443' : '80'
}

/** Opening a URL is the one thing this cell does that the drawer cannot. */
function Link({ url }: { url: string }) {
  if (!url.startsWith('http')) return <span className="text-muted">{url}</span>

  return (
    <button
      title={`Open ${url}`}
      // The row's own click opens the drawer, which is not what a link press means.
      onClick={(event) => {
        event.stopPropagation()
        // The bridge is absent in the browser preview, where a new tab is the
        // closest thing to the desktop app's "hand it to the system browser".
        try {
          BrowserOpenURL(url)
        } catch {
          window.open(url, '_blank', 'noopener')
        }
      }}
      className="min-w-0 truncate text-accent hover:underline"
    >
      {url}
    </button>
  )
}

export const INGRESS_COLUMNS: ResourceColumn[] = [
  NAME_COLUMN,
  NAMESPACE_COLUMN,
  {
    key: 'class',
    label: 'Class',
    min: 100,
    grow: 0.5,
    text: (row) => row.spec?.ingressClassName ?? '—',
  },
  {
    key: 'urls',
    label: 'URLs',
    min: 240,
    grow: 2.4,
    text: (row) => urls(row).join(', ') || '—',
    cell: (row) => {
      const found = urls(row)
      if (found.length === 0) return '—'

      return (
        <span className="flex min-w-0 items-center gap-2">
          {found.map((url) => (
            <Link key={url} url={url} />
          ))}
        </span>
      )
    },
  },
  { key: 'address', label: 'Address', min: 130, grow: 0.9, text: address },
  { key: 'ports', label: 'Ports', min: 80, grow: 0.4, text: ports },
  AGE_COLUMN,
]
