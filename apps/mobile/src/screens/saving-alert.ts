import { useOnlineStatus } from '../online/app-online.ts'

/** What the mark on the More tab stands for, in words for a screen reader; null: saving works, no mark. */
export function useSavingAlert(): string | null {
  const online = useOnlineStatus((status) => status.stop !== null)
  return online ? 'online saving has stopped' : null
}
