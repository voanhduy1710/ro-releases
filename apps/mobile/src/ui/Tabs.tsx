import { Pressable, StyleSheet, View } from 'react-native'
import { useBoxSize } from './art.tsx'
import { ThreeSliceArt } from './FrameArt.tsx'
import { useLook } from './look.tsx'
import { Text } from './Text.tsx'
import { colors, minTouch, type Look } from './theme.ts'

export interface TabItem {
  key: string
  label: string
}

interface Props {
  tabs: TabItem[]
  activeKey: string
  onSelect: (key: string) => void
  variant?: Look
}

const tabArt = {
  idle: { left: 'tab_l', mid: 'tab_m', right: 'tab_r' },
  active: { left: 'tab_a_l', mid: 'tab_a_m', right: 'tab_a_r' }
}

/** A row of equal tabs inside a screen (Status / Equipment / Skills / Rules): art tabs in look A, underlined text in B. */
export function Tabs({ tabs, activeKey, onSelect, variant }: Props) {
  const look = useLook(variant)
  return (
    <View style={styles.row}>
      {tabs.map((tab) => (
        <TabButton key={tab.key} tab={tab} active={tab.key === activeKey} look={look} onSelect={onSelect} />
      ))}
    </View>
  )
}

function TabButton({ tab, active, look, onSelect }: { tab: TabItem; active: boolean; look: Look; onSelect: (key: string) => void }) {
  const { size, onLayout } = useBoxSize()
  return (
    <Pressable
      accessibilityRole="tab"
      aria-selected={active}
      accessibilityState={{ selected: active }}
      onPress={() => onSelect(tab.key)}
      onLayout={onLayout}
      style={[styles.tab, look === 'b' && { borderBottomWidth: 3, borderBottomColor: active ? colors.accent : 'transparent' }]}
    >
      {look === 'a' && size ? <ThreeSliceArt pieces={active ? tabArt.active : tabArt.idle} width={size.width} height={minTouch} scale={2} /> : null}
      <Text kind="label" tone={look === 'b' && !active ? 'muted' : 'normal'} style={{ fontWeight: active ? '700' : '400' }} numberOfLines={1}>
        {tab.label}
      </Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 2, marginBottom: 6 },
  tab: { flex: 1, height: minTouch, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, minWidth: 84 }
})
