// Colours, spacing, text sizes and the look setting of the UI kit. Plain data: no React here, so tests can read it.

/** The two looks the owner can choose between. A = faithful RO windows (art frames, blue title bars, pixel buttons);
 *  B = flat rounded panels with the same colours, gauges, icons and sprites. */
export type Look = 'a' | 'b'

/** Where a look applies. `fight` is the Fight screen; `lists` is every list and text screen (storage, rules, More). */
export type Surface = 'fight' | 'lists'

/** The one setting that switches the kit's look, per surface. */
export interface LookSettings {
  fight: Look
  lists: Look
}

/** The default the owner is asked to confirm: faithful windows for the Fight screen, flat panels for the rest. */
export const defaultLookSettings: LookSettings = { fight: 'a', lists: 'b' }

export function resolveLook(settings: LookSettings, surface: Surface): Look {
  return settings[surface]
}

/** Both surfaces to the same look: what "flip to all A" or "all B" means. */
export function allLooks(look: Look): LookSettings {
  return { fight: look, lists: look }
}

export const colors = {
  ink: '#111111',
  muted: '#55607a',
  navy: '#0b1b4d',
  link: '#1f3f9a',
  good: '#0d6b1d',
  bad: '#b3261e',
  line: '#c8d0e6',
  /** Screen background per look. */
  screen: { a: '#6b7fae', b: '#e9eef8' },
  panel: '#ffffff',
  panelBorder: '#aebbd8',
  titleFlat: '#aac2ec',
  titleLine: '#8294c8',
  accent: '#5a79c8',
  buttonFlat: '#eef2fb',
  buttonFlatPressed: '#a6beec',
  buttonFlatBorder: '#98a8cf',
  buttonDisabled: '#e6e6e6',
  buttonDisabledText: '#7a7a7a',
  iconBox: '#eef2fb',
  iconBoxBorder: '#b7c6e8',
  placeholder: '#dde1ee',
  scrim: 'rgba(8, 12, 28, 0.6)'
} as const

export const spacing = { xs: 2, sm: 4, md: 8, lg: 12, xl: 16 } as const

/** Smallest height of anything the thumb must hit. */
export const minTouch = 44

export type TextKind = 'title' | 'heading' | 'body' | 'label' | 'small' | 'number'
export type TextTone = 'normal' | 'muted' | 'good' | 'bad' | 'info' | 'onDark'

export const textSizes: Record<TextKind, { fontSize: number; lineHeight: number; bold: boolean }> = {
  title: { fontSize: 15, lineHeight: 20, bold: true },
  heading: { fontSize: 14, lineHeight: 20, bold: true },
  body: { fontSize: 14, lineHeight: 20, bold: false },
  label: { fontSize: 13, lineHeight: 18, bold: false },
  small: { fontSize: 12, lineHeight: 16, bold: false },
  number: { fontSize: 13, lineHeight: 18, bold: true }
}

export const toneColors: Record<TextTone, string> = {
  normal: colors.ink,
  muted: colors.muted,
  good: colors.good,
  bad: colors.bad,
  info: colors.link,
  onDark: '#ffffff'
}
