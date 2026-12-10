import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { Button } from './Button.tsx'
import { FlatKitSection, KitSection } from './KitSection.tsx'
import { LookScope, ThemeProvider } from './look.tsx'
import { Scroller } from './Scroller.tsx'
import { Text } from './Text.tsx'
import { Window } from './Window.tsx'
import { allLooks, colors, defaultLookSettings, spacing, type Look, type LookSettings } from './theme.ts'

/** Shows how the one look setting works: two windows that name no look, one on each surface. */
function SettingDemo() {
  const [settings, setSettings] = useState<LookSettings>(defaultLookSettings)
  const flip = (look: Look) => setSettings(allLooks(look))
  return (
    <View style={styles.demo}>
      <View style={styles.row}>
        <Button variant="b" label="Default" onPress={() => setSettings(defaultLookSettings)} />
        <Button variant="b" label="All A" onPress={() => flip('a')} />
        <Button variant="b" label="All B" onPress={() => flip('b')} />
      </View>
      <ThemeProvider settings={settings}>
        <LookScope surface="fight">
          <View style={[styles.surface, { backgroundColor: colors.screen[settings.fight] }]}>
            <Window title="Fight surface">
              <Text kind="label">Look {settings.fight.toUpperCase()}</Text>
            </Window>
          </View>
        </LookScope>
        <LookScope surface="lists">
          <View style={[styles.surface, { backgroundColor: colors.screen[settings.lists] }]}>
            <Window title="Lists surface">
              <Text kind="label">Look {settings.lists.toUpperCase()}</Text>
            </Window>
          </View>
        </LookScope>
      </ThemeProvider>
    </View>
  )
}

/** The shared flat parts once, then every kit component in both looks (only RO windows differ), for checking by eye on web and on the phone. Reached from the smoke screen. */
export function KitGallery() {
  return (
    <Scroller style={{ backgroundColor: colors.screen.b }}>
      <Text kind="title" style={styles.heading}>Shared flat parts (one style everywhere)</Text>
      <FlatKitSection />
      <Text kind="title" style={styles.heading}>Look setting</Text>
      <SettingDemo />
      <Text kind="title" style={styles.heading}>Look A: faithful RO windows</Text>
      <ThemeProvider settings={allLooks('a')}>
        <View style={{ backgroundColor: colors.screen.a }}>
          <KitSection />
        </View>
      </ThemeProvider>
      <Text kind="title" style={styles.heading}>Look B: flat panels</Text>
      <ThemeProvider settings={allLooks('b')}>
        <View style={{ backgroundColor: colors.screen.b }}>
          <KitSection />
        </View>
      </ThemeProvider>
    </Scroller>
  )
}

const styles = StyleSheet.create({
  heading: { padding: spacing.lg },
  demo: { gap: spacing.md, paddingHorizontal: spacing.lg },
  row: { flexDirection: 'row', gap: spacing.md },
  surface: { padding: spacing.md }
})
