import {
  CircleAlert,
  CircleCheck,
  Copy,
  Download,
  ExternalLink,
  Info,
  RefreshCw,
  type LucideIcon,
} from 'lucide-react'
import { useEffect } from 'react'
import { copyText } from '@/shared/lib/clipboard'
import { cn } from '@/shared/lib/cn'
import { ErrorText } from '@/shared/ui/ErrorText'
import { IconButton } from '@/shared/ui/IconButton'
import { useUpdates } from './update.store'
import type { UpdateStatus } from './update.types'

const BUTTON =
  'flex shrink-0 items-center gap-1.5 rounded-md border border-line px-2.5 py-1.5 text-sm text-muted transition-colors hover:bg-raised hover:text-text disabled:opacity-40'

const PRIMARY =
  'flex shrink-0 items-center gap-1.5 rounded-md bg-accent px-2.5 py-1.5 text-sm font-medium text-base transition-opacity disabled:opacity-40'

type Report = {
  icon: LucideIcon
  tint: string
  /** Only the icon of a check in flight turns. */
  spin?: boolean
  /** What the state is, in one line. */
  headline: string
  /** What it means and what the buttons below will do about it. */
  detail: string
}

/**
 * Every state names its own next step: a check that reports nothing actionable is
 * a check the reader has to guess at.
 */
function report(status: UpdateStatus | null, checking: boolean, failed: boolean): Report {
  if (checking && !status) {
    return {
      icon: RefreshCw,
      tint: 'text-faint',
      spin: true,
      headline: 'Looking for a newer release…',
      detail: 'Reading the latest published release from GitHub.',
    }
  }
  if (!status) {
    return failed
      ? {
          icon: CircleAlert,
          tint: 'text-danger',
          headline: 'The check did not finish',
          detail: 'Nothing was installed or changed. The reason is below — copy it, then check again.',
        }
      : {
          icon: Info,
          tint: 'text-faint',
          headline: 'Not checked yet',
          detail: 'Check again reads the latest published release.',
        }
  }
  if (status.development) {
    return {
      icon: Info,
      tint: 'text-info',
      headline: `Development build (${status.current})`,
      detail:
        'A build from a local tree follows the repository, not the releases, so Nens never offers to replace it.',
    }
  }
  if (!status.available) {
    return {
      icon: CircleCheck,
      tint: 'text-ok',
      headline: `Nens ${status.current} is up to date`,
      detail: 'No newer release has been published. There is nothing to do.',
    }
  }
  if (status.canInstall) {
    return {
      icon: Download,
      tint: 'text-accent',
      headline: `Nens ${status.latest} is available — you are running ${status.current}`,
      detail:
        'Install and restart downloads the installer, verifies its published checksum, then closes Nens so the installer can replace it. Your settings and kubeconfigs are untouched.',
    }
  }
  return {
    icon: ExternalLink,
    tint: 'text-accent',
    headline: `Nens ${status.latest} is available — you are running ${status.current}`,
    detail: status.upgrade
      ? 'Nens cannot replace itself on this platform. Installed from the Homebrew tap? Run the command below. Otherwise open the release page and put the new build over this copy.'
      : 'Nens cannot replace itself on this platform. Open the release page, download the build for your system, and put it over this copy.',
  }
}

const clock = (at: number) =>
  new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

/** The line to paste into a terminal, spelled out rather than described. */
function Command({ command }: { command: string }) {
  return (
    <div className="flex items-start gap-1 rounded-md border border-line bg-base py-1 pl-2 pr-1">
      {/* Ligatures off: a mono font that draws `--` as one long dash mistypes the
          command for anyone reading it rather than copying it. */}
      <code className="min-w-0 flex-1 break-all font-mono text-2xs text-text [font-variant-ligatures:none]">
        {command}
      </code>
      <IconButton
        label="Copy this command"
        onClick={() => void copyText(command)}
        className="grid size-5 shrink-0 place-items-center rounded text-faint transition-colors hover:bg-raised hover:text-accent"
      >
        <Copy className="size-3" />
      </IconButton>
    </div>
  )
}

/** The release page URL, in full and copyable — a link nobody can read is not a link. */
function ReleaseLink({ url, onOpen }: { url: string; onOpen: () => void }) {
  return (
    <div className="flex items-start gap-1">
      <button
        title="Open in your browser"
        onClick={onOpen}
        className="min-w-0 flex-1 break-all text-left font-mono text-2xs text-faint underline decoration-dotted transition-colors hover:text-accent"
      >
        {url}
      </button>
      <IconButton
        label="Copy this link"
        onClick={() => void copyText(url)}
        className="grid size-5 shrink-0 place-items-center rounded text-faint transition-colors hover:bg-raised hover:text-accent"
      >
        <Copy className="size-3" />
      </IconButton>
    </div>
  )
}

export function UpdateSection() {
  const { status, checking, installing, error, checkedAt, check, install, openRelease } = useUpdates()
  const state = report(status, checking, error !== null)

  useEffect(() => {
    void check()
  }, [check])

  return (
    <div className="border-t border-line px-4 py-3">
      <div className="flex items-center gap-2 pb-2">
        <span className="text-2xs uppercase tracking-wide text-faint">Updates</span>
        {checkedAt !== null && (
          <span className="text-2xs text-faint">checked at {clock(checkedAt)}</span>
        )}
        <button
          disabled={checking}
          onClick={() => void check()}
          className="ml-auto flex items-center gap-1 rounded px-1.5 py-0.5 text-2xs text-faint transition-colors hover:bg-raised hover:text-text disabled:opacity-40"
        >
          <RefreshCw className={cn('size-3', checking && 'animate-spin')} />
          Check again
        </button>
      </div>

      <div className="flex select-text gap-2">
        <state.icon className={cn('mt-0.5 size-4 shrink-0', state.tint, state.spin && 'animate-spin')} />
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-sm text-text">{state.headline}</p>
          <p className="text-xs leading-relaxed text-muted">{state.detail}</p>
          {status?.available && status.upgrade && <Command command={status.upgrade} />}
          {status?.page && <ReleaseLink url={status.page} onOpen={() => void openRelease()} />}
        </div>
      </div>

      {status?.available && (
        <div className="flex items-center justify-end gap-2 pt-2.5">
          <button onClick={() => void openRelease()} className={status.canInstall ? BUTTON : PRIMARY}>
            <ExternalLink className="size-3.5" />
            Release notes
          </button>
          {status.canInstall && (
            <button disabled={installing} onClick={() => void install()} className={PRIMARY}>
              <Download className={cn('size-3.5', installing && 'animate-pulse')} />
              {installing ? 'Downloading…' : 'Install and restart'}
            </button>
          )}
        </div>
      )}

      {installing && (
        <p className="select-text pt-1.5 text-2xs text-faint">
          Downloading and verifying the installer. Nens closes on its own once it starts — accept the
          Windows elevation prompt to let it replace this copy.
        </p>
      )}

      {error && <ErrorText message={error} className="pt-2 text-2xs" />}
    </div>
  )
}
