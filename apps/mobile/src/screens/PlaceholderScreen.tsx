import { View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { LookScope } from '../ui/look.tsx'
import { Text } from '../ui/Text.tsx'
import { Window } from '../ui/Window.tsx'
import { colors } from '../ui/theme.ts'

interface Props {
  title: string
  /** What will be here, one line each. */
  lines: string[]
}

/** A tab that has no screen yet: a window that says what will be there. Replaced tab by tab as the screens are built. */
export function PlaceholderScreen({ title, lines }: Props) {
  const insets = useSafeAreaInsets()
  return (
    <LookScope surface="lists">
      <View style={{ flex: 1, backgroundColor: colors.screen.b, padding: 12, paddingTop: 12 + insets.top }}>
        <Window title={title}>
          {lines.map((line) => (
            <Text key={line} kind="body" style={{ marginBottom: 4 }}>
              {line}
            </Text>
          ))}
        </Window>
      </View>
    </LookScope>
  )
}
