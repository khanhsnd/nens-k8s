import { AddClusterDialog } from './AddClusterDialog'
import { useKubeconfigs } from './kubeconfig.store'
import { SourcesDialog } from './SourcesDialog'

/** Mounted once: the tree, the hotbar and the first-run page all open the same two. */
export function KubeconfigDialogs() {
  const dialog = useKubeconfigs((s) => s.dialog)
  const close = useKubeconfigs((s) => s.closeDialog)

  if (dialog?.kind === 'add') return <AddClusterDialog start={dialog.start} onClose={close} />
  if (dialog?.kind === 'sources') return <SourcesDialog onClose={close} />
  return null
}
