import { useStore } from 'zustand'
import { useOnlineStatus } from '../online/app-online.ts'
import { saveStatus } from '../save/save-status.ts'

/** What the mark on the More tab stands for, in words for a screen reader; null: saving works, no mark. */
export function useSavingAlert(): string | null {
  const online = useOnlineStatus((status) => status.stop !== null)
  const local = useStore(saveStatus, (status) => status.lastProblem !== null)
  if (local) return 'the game is not being saved'
  return online ? 'online saving has stopped' : null
}
