import { create } from 'zustand'
import { useOpenTab } from './open-tab.ts'

/** The parts of the More tab that a message elsewhere can lead to. */
export type MoreSection = 'save' | 'online'

/** The part to bring on screen when the More tab is next in front; null: none. The tab clears it. */
export const useMoreTarget = create<{ section: MoreSection | null }>(() => ({ section: null }))

/** Opens the More tab, scrolled to one of its parts. */
export function useOpenMore(): (section: MoreSection) => void {
  const openTab = useOpenTab()
  return (section) => {
    useMoreTarget.setState({ section })
    openTab('/more')
  }
}
