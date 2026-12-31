/** Where this copy of Nens stands against the newest published release. */
export type UpdateStatus = {
  current: string
  latest: string
  available: boolean
  /** Only the Windows builds replace themselves; elsewhere the release page is the answer. */
  canInstall: boolean
  page: string
  /** The platform's one-line upgrade command, empty where there is none. */
  upgrade: string
  development: boolean
}
