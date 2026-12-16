import { StrictMode, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { AppShell } from '@/app/layout/AppShell'
import { startHeartbeat } from '@/shared/lib/heartbeat'
import { watchForCrashes } from '@/shared/lib/report'
import { ErrorBoundary } from '@/shared/ui/ErrorBoundary'
import { TooltipProvider } from '@/shared/ui/Tooltip'
import '@/styles/global.css'

watchForCrashes()

/** Beats only once React has mounted, so "frontend running" in the log means the UI rendered. */
function Heartbeat() {
  useEffect(startHeartbeat, [])
  return null
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <TooltipProvider>
        <AppShell />
        <Heartbeat />
      </TooltipProvider>
    </ErrorBoundary>
  </StrictMode>,
)
