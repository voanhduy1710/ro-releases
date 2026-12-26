import { useIsFocused } from 'expo-router'
import { useEffect, useRef, type ReactNode } from 'react'
import { View, type ScrollViewInstance } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { onlineSave, ratesSync } from '../../online/app-online.ts'
import { SaveSection } from '../../save/SaveSection.tsx'
import { useMoreTarget, type MoreSection } from '../../ui/more-target.ts'
import { Scroller } from '../../ui/Scroller.tsx'
import { colors } from '../../ui/theme.ts'
import { DebugSection } from './DebugSection.tsx'
import { isDevBuild } from '../../platform/build-kind.ts'
import { SettingsPages } from './SettingsPages.tsx'
import { OnlineSaveSection } from './OnlineSaveSection.tsx'
import { RatesSection } from './RatesSection.tsx'
import { UpdatesSection } from './UpdatesSection.tsx'
import { HardResetSection } from './HardResetSection.tsx'

/** Settings, account, saves and information; debug tools exist only in development builds. */
export function MoreScreen() {
  const insets = useSafeAreaInsets()
  const box = useRef<ScrollViewInstance>(null)
  const tops = useRef<Partial<Record<MoreSection, number>>>({})
  const target = useMoreTarget((store) => store.section)
  const focused = useIsFocused()
  // A tab that is not in front has no layout: the part is brought up once the tab is in front and its place is known.
  const bringUp = (): void => {
    const { section } = useMoreTarget.getState()
    const top = section === null ? undefined : tops.current[section]
    if (!focused || top === undefined) return
    useMoreTarget.setState({ section: null })
    box.current?.scrollTo({ y: Math.max(0, top - 12), animated: false })
  }
  useEffect(bringUp, [target, focused])
  const part = (section: MoreSection, children: ReactNode) => (
    <View
      onLayout={({ nativeEvent: { layout } }) => {
        if (layout.height === 0) return
        tops.current[section] = layout.y
        bringUp()
      }}
    >
      {children}
    </View>
  )
  return (
    <View style={{ flex: 1, backgroundColor: colors.screen.b, paddingTop: insets.top }}>
      <Scroller boxRef={box} contentStyle={{ padding: 12, gap: 10 }}>
        <UpdatesSection />
        {part('save', <SaveSection />)}
        {part('online', <OnlineSaveSection online={onlineSave} />)}
        <RatesSection status={ratesSync.status} />
        <SettingsPages />
        {isDevBuild() ? <DebugSection /> : null}
        <HardResetSection />
      </Scroller>
    </View>
  )
}
