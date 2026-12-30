import { isProduction } from './cluster.model'

export function ProductionTag({ name }: { name: string }) {
  if (!isProduction(name)) return null
  return (
    <span className="shrink-0 rounded bg-danger px-1.5 text-2xs font-semibold text-base">PROD</span>
  )
}
