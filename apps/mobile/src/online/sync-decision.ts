import type { SaveSummary } from './save-summary.ts'

/** What the online save says about itself, kept next to the save text on the server. */
export type OnlineMeta = {
  revision: number
  updatedAt: string
  device: string
  appVersion: string
  saveVersion: number
  summary: SaveSummary
}

export type SyncTrigger = 'start' | 'auto' | 'manualSave' | 'manualLoad'

export type SyncDecision =
  | 'upload'
  | 'offerDownload'
  | 'download'
  | 'warnBeforeOverwrite'
  | 'blockedNewerFormat'
  | 'pauseAuto'
  | 'nothing'

export type SyncInput = {
  /** The online revision this device's save descends from; null: never synced. */
  baseRevision: number | null
  /** null: there is no online save. */
  remote: OnlineMeta | null
  appSaveVersion: number
  trigger: SyncTrigger
}

/** What to do about the online save. A newer online format wins over every revision rule. */
export function decideSync({ baseRevision, remote, appSaveVersion, trigger }: SyncInput): SyncDecision {
  if (remote === null) {
    return trigger === 'auto' || trigger === 'manualSave' ? 'upload' : 'nothing'
  }
  if (remote.saveVersion > appSaveVersion) {
    return trigger === 'auto' ? 'pauseAuto' : 'blockedNewerFormat'
  }
  if (remote.revision === baseRevision) {
    switch (trigger) {
      case 'start':
        return 'nothing'
      case 'manualLoad':
        return 'download'
      default:
        return 'upload'
    }
  }
  switch (trigger) {
    case 'start':
      return 'offerDownload'
    case 'auto':
      return 'pauseAuto'
    case 'manualSave':
      return 'warnBeforeOverwrite'
    case 'manualLoad':
      return 'download'
  }
}
