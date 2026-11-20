import { createContext, useContext, type ReactNode } from 'react'
import { defaultLookSettings, resolveLook, type Look, type LookSettings, type Surface } from './theme.ts'

const SettingsContext = createContext<LookSettings>(defaultLookSettings)
const LookContext = createContext<Look>(resolveLook(defaultLookSettings, 'lists'))

/** Put once at the top of the app: every kit component under it follows `settings`. */
export function ThemeProvider({ settings, children }: { settings: LookSettings; children: ReactNode }) {
  return (
    <SettingsContext.Provider value={settings}>
      <LookContext.Provider value={resolveLook(settings, 'lists')}>{children}</LookContext.Provider>
    </SettingsContext.Provider>
  )
}

/** Wraps one screen: its kit components take the look chosen for that surface (the Fight screen, or the lists). */
export function LookScope({ surface, children }: { surface: Surface; children: ReactNode }) {
  const settings = useContext(SettingsContext)
  return <LookContext.Provider value={resolveLook(settings, surface)}>{children}</LookContext.Provider>
}

/** The look a component draws in: its own `variant` prop when given, else the one from the nearest scope. */
export function useLook(variant?: Look): Look {
  const inherited = useContext(LookContext)
  return variant ?? inherited
}
