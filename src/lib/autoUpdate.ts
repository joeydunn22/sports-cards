/** Screens with nothing to lose when the app reloads onto a new version: their search and filters survive it. */
const SAFE_SCREENS = ['/', '/scan']

export type UpdateState = {
  /** A newer version is live. */
  outdated: boolean
  pathname: string
  /** Something is being saved or uploaded. */
  saving: boolean
  typing: boolean
  dialogOpen: boolean
  /** The app already reloaded for this version and is still on the old one. */
  alreadyTried: boolean
}

/** May the app reload onto the new version right now, without getting in the way? */
export function canUpdateNow({ outdated, pathname, saving, typing, dialogOpen, alreadyTried }: UpdateState): boolean {
  return outdated && !alreadyTried && SAFE_SCREENS.includes(pathname) && !saving && !typing && !dialogOpen
}
