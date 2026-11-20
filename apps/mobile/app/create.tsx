import { CreateCharacter } from '../src/screens/create/CreateCharacter.tsx'
import { ThemeProvider } from '../src/ui/look.tsx'
import { defaultLookSettings } from '../src/ui/theme.ts'

/** Character creation. It sits outside the tab shell (no tab bar), so it brings its own look settings. */
export default function CreateRoute() {
  return (
    <ThemeProvider settings={defaultLookSettings}>
      <CreateCharacter />
    </ThemeProvider>
  )
}
