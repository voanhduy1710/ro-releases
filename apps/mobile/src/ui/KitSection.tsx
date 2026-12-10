import { useState, type ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import { Badge } from './Badge.tsx'
import { Button } from './Button.tsx'
import { Chip } from './Chip.tsx'
import { EmptyState } from './EmptyState.tsx'
import { Gauge } from './Gauge.tsx'
import { ItemIcon } from './ItemIcon.tsx'
import { ListRow } from './ListRow.tsx'
import { PopupFrame } from './Popup.tsx'
import { Scroller } from './Scroller.tsx'
import { SegmentedTabs } from './SegmentedTabs.tsx'
import { Sheet } from './Sheet.tsx'
import { SkillIcon } from './SkillIcon.tsx'
import { Strip } from './Strip.tsx'
import { TabBar, type TabBarItem } from './TabBar.tsx'
import { Tabs } from './Tabs.tsx'
import { Text } from './Text.tsx'
import { showToast } from './toast-store.ts'
import { Window } from './Window.tsx'
import { colors, radius, spacing } from './theme.ts'

const navItems: TabBarItem[] = [
  { key: 'fight', label: 'Fight', icon: 'battle' },
  { key: 'party', label: 'Party', icon: 'party' },
  { key: 'character', label: 'Character', icon: 'status', badge: 3 },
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
        <Text kind="display">Display 20 bold</Text>
        <Text kind="title">Title 16 bold</Text>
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
          <Button label="Delete" danger />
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

const badgedTabs = [
  { key: 'status', label: 'Status', badge: 3 },
  { key: 'equipment', label: 'Equipment' },
  { key: 'skills', label: 'Skills', badge: 120 },
  { key: 'roster', label: 'Roster' },
  { key: 'rules', label: 'Rules' }
]
const twoTabs = [
  { key: 'parties', label: 'Parties' },
  { key: 'presets', label: 'Presets', badge: 2 }
]

function Card({ title, testID, children }: { title: string; testID: string; children: ReactNode }) {
  return (
    <View testID={testID} style={styles.card}>
      <Text kind="heading">{title}</Text>
      {children}
    </View>
  )
}

/** The shared flat parts (one style in every look), once each. Used by the kit gallery. */
export function FlatKitSection() {
  const [sheetOpen, setSheetOpen] = useState(false)
  const [underline, setUnderline] = useState('status')
  const [segment, setSegment] = useState('parties')
  const [chip, setChip] = useState('all')
  const [toasts, setToasts] = useState(0)
  return (
    <View style={styles.section}>
      <Card title="Sheet" testID="kit-sheet-card">
        <Button testID="kit-sheet-open" label="Open sheet" onPress={() => setSheetOpen(true)} />
        <Sheet testID="kit-sheet" visible={sheetOpen} title="Pick a map" onRequestClose={() => setSheetOpen(false)}
          footer={<Button label="Done" selected onPress={() => setSheetOpen(false)} />}>
          {Array.from({ length: 8 }, (_, i) => <Text key={i} kind="body">Map choice {i + 1}</Text>)}
        </Sheet>
      </Card>

      <Card title="Segmented tabs" testID="kit-tabs">
        <View testID="kit-tabs-underline"><SegmentedTabs items={badgedTabs} activeKey={underline} onSelect={setUnderline} /></View>
        <View testID="kit-tabs-segment"><SegmentedTabs variant="segment" items={twoTabs} activeKey={segment} onSelect={setSegment} /></View>
      </Card>

      <Card title="Chips" testID="kit-chips">
        <View style={styles.row}>
          <Chip label="All" selected={chip === 'all'} onPress={() => setChip('all')} />
          <Chip label="Prontera" tag={{ text: 'Town', tone: 'info' }} selected={chip === 'prt'} onPress={() => setChip('prt')} />
          <Chip label="Orc Village" tag={{ text: 'Too strong', tone: 'bad' }} selected={chip === 'orc'} onPress={() => setChip('orc')} />
          <Chip label="Payon Cave" tag={{ text: 'Good', tone: 'good' }} badge={4} selected={chip === 'pay'} onPress={() => setChip('pay')} />
          <Chip label="Locked" disabled />
        </View>
      </Card>

      <Card title="Badges" testID="kit-badges">
        <View style={styles.row}>
          <Badge count={1} />
          <Badge count={42} tone="warn" />
          <Badge count={250} tone="info" />
          <Badge label="New" />
        </View>
      </Card>

      <Card title="Strips" testID="kit-strips">
        <Strip testID="kit-strip-info" tone="info" text="Party is resting" detail="Back to the fight at 80% HP" />
        <Strip testID="kit-strip-warn" tone="warn" text="Potions low" actions={[{ label: 'Restock', onPress: () => showToast('Restock opened') }]} />
        <Strip testID="kit-strip-bad" tone="bad" text="Party wiped" detail="Lost 1% exp" actions={[{ label: 'Retry', onPress: () => undefined }, { label: 'Town', onPress: () => undefined }]} />
        <Strip testID="kit-strip-good" tone="good" text="Level up!" onPress={() => showToast('Level up seen', 'good')} />
      </Card>

      <Card title="Toast" testID="kit-toast-card">
        <Button testID="kit-toast" label="Show toast" onPress={() => { setToasts((n) => n + 1); showToast(`Toast number ${toasts + 1}`) }} />
      </Card>

      <Card title="Empty state" testID="kit-empty-card">
        <View testID="kit-empty"><EmptyState text="No items here yet. Fight to collect some." action={{ label: 'Go fight', onPress: () => showToast('Off to fight') }} /></View>
      </Card>
    </View>
  )
}

const styles = StyleSheet.create({
  card: { gap: spacing.md, padding: spacing.lg, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.panelBorder, borderRadius: radius.card },
  section: { gap: spacing.md, padding: spacing.md },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, alignItems: 'center' },
  gauges: { gap: spacing.md },
  popupBox: { height: 220, overflow: 'hidden', position: 'relative' }
})
