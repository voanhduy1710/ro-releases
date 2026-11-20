import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { Button } from './Button.tsx'
import { Gauge } from './Gauge.tsx'
import { ItemIcon } from './ItemIcon.tsx'
import { ListRow } from './ListRow.tsx'
import { PopupFrame } from './Popup.tsx'
import { Scroller } from './Scroller.tsx'
import { SkillIcon } from './SkillIcon.tsx'
import { TabBar, type TabBarItem } from './TabBar.tsx'
import { Tabs } from './Tabs.tsx'
import { Text } from './Text.tsx'
import { Window } from './Window.tsx'
import { spacing } from './theme.ts'

const navItems: TabBarItem[] = [
  { key: 'fight', label: 'Fight', icon: 'battle' },
  { key: 'party', label: 'Party', icon: 'party' },
  { key: 'character', label: 'Character', icon: 'status' },
  { key: 'storage', label: 'Storage', icon: 'item' },
  { key: 'more', label: 'More', icon: 'option' }
]
const subTabs = [
  { key: 'status', label: 'Status' },
  { key: 'equipment', label: 'Equipment' },
  { key: 'skills', label: 'Skills' }
]

/** Every kit component once, in whatever look the surrounding `ThemeProvider` says. Used by the kit gallery. */
export function KitSection() {
  const [tab, setTab] = useState('status')
  const [nav, setNav] = useState('fight')
  const [taps, setTaps] = useState(0)
  return (
    <View style={styles.section}>
      <Window title="Text styles">
        <Text kind="title">Title text 15 bold</Text>
        <Text kind="heading">Heading 14 bold</Text>
        <Text kind="body">Body 14 regular</Text>
        <Text kind="label">Label 13</Text>
        <Text kind="small" tone="muted">Small muted 12</Text>
        <Text kind="number">1,234 / 5,678</Text>
        <Text kind="small" tone="good">good</Text>
        <Text kind="small" tone="bad">bad</Text>
        <Text kind="small" tone="info">info</Text>
      </Window>

      <Window title="Buttons" onClose={() => setTaps((n) => n + 1)}>
        <View style={styles.row}>
          <Button label={`Tapped ${taps}`} onPress={() => setTaps((n) => n + 1)} />
          <Button label="Selected" selected />
          <Button label="Disabled" disabled />
        </View>
        <View style={[styles.row, { marginTop: spacing.md }]}>
          <Button label="+" minWidth={44} />
          <Button label="Sell" icon={<ItemIcon itemId={909} name="Jellopy" scale={1} />} />
        </View>
      </Window>

      <Window title="Gauges">
        <View style={styles.gauges}>
          <Gauge kind="hp" value={469} max={538} />
          <Gauge kind="sp" value={66} max={68} />
          <Gauge kind="exp" value={1820} max={4474} />
          <Gauge kind="hp" value={0} max={100} />
          <Gauge kind="hp" value={3} max={1000} />
          <Gauge kind="hp" value={100} max={100} />
          <Gauge kind="hp" value={60} max={100} size="mini" style={{ width: 64 }} />
        </View>
      </Window>

      <Window>
        <Tabs tabs={subTabs} activeKey={tab} onSelect={setTab} />
        <Text kind="small" tone="muted">Window without a title; tab: {tab}</Text>
      </Window>

      <Window title="Rows, item and skill icons">
        <ListRow left={<ItemIcon itemId={501} name="Red Potion" amount={58} />} title="Red Potion" subtitle="25z each · weight 7" right={<Button label="Sell" minWidth={56} />} />
        <ListRow left={<ItemIcon itemId={909} name="Jellopy" amount={1243} />} title="Jellopy" subtitle="3z each · weight 1" right={<Text kind="number">×1,243</Text>} />
        <ListRow left={<ItemIcon itemId={999999} name="Unknown thing" />} title="Item with no art" subtitle="shows its name in the box" />
        <ListRow left={<SkillIcon aegisName="SM_BASH" name="Bash" />} title="Bash" subtitle="Level 3 · SP 8" />
        <ListRow left={<SkillIcon aegisName="NOT_A_SKILL" name="Mystery" dimmed />} title="Skill with no art" reason="Needs Sword Mastery 1" disabled last />
      </Window>

      <Window title="Scroll container">
        <View style={{ height: 120 }}>
          <Scroller>
            {Array.from({ length: 12 }, (_, i) => (
              <Text key={i} kind="label" style={{ paddingVertical: 4 }}>
                Scrolls inside a fixed height, line {i + 1}
              </Text>
            ))}
          </Scroller>
        </View>
      </Window>

      <View style={styles.popupBox}>
        <PopupFrame
          title="Update available"
          buttons={[
            { label: 'Later', onPress: () => undefined },
            { label: 'Update', onPress: () => undefined }
          ]}
        >
          <Text kind="body">Version 0.1.1 is ready to install.</Text>
        </PopupFrame>
      </View>

      <TabBar items={navItems} activeKey={nav} onSelect={setNav} />
    </View>
  )
}

const styles = StyleSheet.create({
  section: { gap: spacing.md, padding: spacing.md },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, alignItems: 'center' },
  gauges: { gap: spacing.md },
  popupBox: { height: 220, overflow: 'hidden', position: 'relative' }
})
