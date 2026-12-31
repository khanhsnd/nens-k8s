import { Download } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useDock } from '@/features/dock/dock.store'
import { cn } from '@/shared/lib/cn'
import { Dialog } from '@/shared/ui/Dialog'
import { notify } from '@/shared/ui/toast.store'
import { useUpdates } from './update.store'

/**
 * The offer, where it is seen without opening anything: present only while there
 * is a newer release, and one click from running it.
 */
export function UpdateButton() {
  const { status, installing, watch, install, openRelease } = useUpdates()
  const [asking, setAsking] = useState(false)

  useEffect(() => watch(), [watch])

  if (!status?.available) return null

  const apply = async () => {
    setAsking(false)
    await install()
    const failure = useUpdates.getState().error
    if (failure) notify({ tone: 'danger', title: 'The update did not install', detail: failure })
  }

  // Restarting ends every shell, so an open one is worth one question.
  const click = () => {
    if (!status.canInstall) return void openRelease()
    if (useDock.getState().tools.length > 0) return setAsking(true)
    void apply()
  }

  return (
    <>
      <button
        onClick={click}
        disabled={installing}
        title={
          status.canInstall
            ? `Download Nens ${status.latest}, then restart`
            : `Open the download page for Nens ${status.latest}`
        }
        className="flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md bg-accent px-2.5 text-sm font-medium text-base transition-opacity hover:opacity-90 disabled:opacity-60"
      >
        <Download className={cn('size-3.5', installing && 'animate-pulse')} />
        {installing ? 'Updating…' : `Update to ${status.latest}`}
      </button>

      {asking && (
        <Dialog title={`Restart to update to ${status.latest}?`} onClose={() => setAsking(false)}>
          <p className="p-4 text-sm text-muted">
            Nens closes and starts again. Open shells and log streams will end.
          </p>
          <div className="flex justify-end gap-2 border-t border-line px-4 py-3">
            <button
              autoFocus
              onClick={() => setAsking(false)}
              className="rounded-md px-3 py-1.5 text-sm text-muted hover:bg-raised hover:text-text"
            >
              Not now
            </button>
            <button
              onClick={() => void apply()}
              className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-base"
            >
              Update and restart
            </button>
          </div>
        </Dialog>
      )}
    </>
  )
}
