import { Beat } from '@bindings/go/app/HealthAPI'

const EVERY_MS = 5000

/**
 * Tells the backend's watchdog the page is still running. When the beats stop —
 * a frozen webview, a stuck UI thread — the backend writes its goroutine stacks
 * beside nens.log, which is the only trace a spinning cursor leaves.
 *
 * In the browser preview there is no bridge: the first call throws, and the
 * heartbeat stops rather than throwing every five seconds.
 */
export function startHeartbeat(): () => void {
  let timer: number | undefined

  const beat = () => {
    try {
      void Beat().catch(() => {})
    } catch {
      window.clearInterval(timer)
    }
  }

  beat()
  timer = window.setInterval(beat, EVERY_MS)
  return () => window.clearInterval(timer)
}
