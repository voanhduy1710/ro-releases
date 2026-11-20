import { Tabs } from 'expo-router'
import { View } from 'react-native'
import { ShellTabBar } from '../../src/screens/ShellTabBar.tsx'
import { ThemeProvider } from '../../src/ui/look.tsx'
import { colors, defaultLookSettings } from '../../src/ui/theme.ts'

/**
 * The shell: the five tabs and the bar under them. Each tab is one route file in this folder. The column is as
 * wide as a phone at most, so the web build on a wide window still looks like the phone screen.
 */
export default function TabsLayout() {
  return (
    <ThemeProvider settings={defaultLookSettings}>
      <View style={{ flex: 1, alignItems: 'center', backgroundColor: colors.screen.a }}>
        <View style={{ flex: 1, width: '100%', maxWidth: 480 }}>
          <Tabs tabBar={(props) => <ShellTabBar {...props} />} screenOptions={{ headerShown: false }}>
            <Tabs.Screen name="fight" />
            <Tabs.Screen name="party" />
            <Tabs.Screen name="character" />
            <Tabs.Screen name="storage" />
            <Tabs.Screen name="more" />
          </Tabs>
        </View>
      </View>
    </ThemeProvider>
  )
}
