import { useLocalSearchParams } from 'expo-router'
import { CreateCharacter } from '../src/screens/create/CreateCharacter.tsx'
import { ThemeProvider } from '../src/ui/look.tsx'
import { defaultLookSettings } from '../src/ui/theme.ts'

/**
 * Character creation. It sits outside the tab shell (no tab bar), so it brings its own look settings.
 * `?from=character` (the Character tab's switcher) returns there on the new character.
 */
export default function CreateRoute() {
  const { from } = useLocalSearchParams<{ from?: string }>()
  return (
    <ThemeProvider settings={defaultLookSettings}>
      <CreateCharacter from={typeof from === 'string' ? from : undefined} />
    </ThemeProvider>
  )
}
