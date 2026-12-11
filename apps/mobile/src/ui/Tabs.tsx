import { SegmentedTabs } from './SegmentedTabs.tsx'
import type { Look } from './theme.ts'

export interface TabItem {
  key: string
  label: string
}

interface Props {
  tabs: TabItem[]
  activeKey: string
  onSelect: (key: string) => void
  /** Kept so callers compile; every look now draws the same flat underline row. */
  variant?: Look
}

/** A row of tabs inside a screen (Status / Equipment / Skills / Rules). */
export function Tabs({ tabs, activeKey, onSelect }: Props) {
  return <SegmentedTabs items={tabs} activeKey={activeKey} onSelect={onSelect} variant="underline" />
}
