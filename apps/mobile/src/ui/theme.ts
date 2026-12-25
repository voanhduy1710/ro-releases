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
  scrim: 'rgba(8, 12, 28, 0.6)',

  // Shared flat surfaces: chips, sheets, strips, badges, toasts.
  warn: '#8a5a00',
  warnBg: '#fff3d6',
  badBg: '#fde8e6',
  goodBg: '#e3f4e6',
  infoBg: '#e6edfb',
  chip: '#ffffff',
  chipSelected: '#234b90',
  chipBorder: '#98a8cf',
  sheet: '#ffffff',
  grab: '#c8d0e6',
  focus: '#5a79c8', // same value as accent
  toast: '#19243c',
  // Toast bars: lighter than good/bad/link so they reach 3:1 against the dark toast.
  toastInfo: '#8fb0ff',
  toastGood: '#6fcf7f',
  toastBad: '#ff8a80',
  banner: '#7a8dc0',

  // Plain values moved out of components, each under its role.
  black: '#000000',
  white: '#ffffff',
  roNavy: '#283c65',
  switchTrackOff: '#c4cce4',
  nameBox: '#ffffff',
  statusBar: '#e3e9f6',
  statusBarBorder: '#c3c3c3',
  needMet: '#e6f2e6',
  needUnmet: '#fbe3e1',
  needNone: '#eceff6',
  doll: '#e3e8f4',
  ringOn: '#e69a1c',
  ruleCard: '#f6f8fd',
  ruleChip: '#e3eafb',
  ruleChipBad: '#fbe5e3',
  statLabel: '#c5d0ea',
  hairChosen: '#c8d8f6',
  hairChosenBorder: '#e0a030',
  hexFrame: '#6f86c6',
  hexFill: '#7b97d1',
  heldBorder: '#ffffff',
  loginLabel: '#526b9b',
  loginBoxBorder: '#7988a2',
  loginBoxBg: '#f7f8fa',
  warningBg: '#fdeceb',
  iconBadge: 'rgba(255,255,255,0.85)',
  textShadow: '#26335a',
  sceneBorder: '#2f3b66',
  scene: { grass: '#6fa84a', road: '#9ca16a', roadEdge: '#838f57', roadMark: '#b4b17c' },
  minimap: {
    border: '#243354', bg: '#e1e6f0', map: '#42533b', road: '#7b825c', roadEdge: '#a2a477',
    dotBorder: '#163124', dot: '#63ff87'
  },
  button: {
    border: '#8e96a3', borderDown: '#647392', highlight: '#ffffff', base: '#e6e8ec', baseDown: '#b6c9e8',
    disabled: '#dedee0', danger: '#efc9c9', gloss: '#f7f8fa', glossDown: '#a9bddf', glossDanger: '#f8e4e4'
  },
  tabBar: { art: '#9eb6e4', artLine: '#4a5a8c', text: '#1d2b57', flatLine: '#c3cde6' },
  titleBar: { dot: '#a9c6ef', dotBorder: '#4f6998', text: '#172e51', closeBg: '#c1d5f0' },
  /** Element chip backgrounds. */
  element: {
    Neutral: '#e4e6ec', Water: '#cfe3fb', Earth: '#e6d9b8', Fire: '#fbd9c8', Wind: '#d8f0d0',
    Poison: '#d4ecc8', Holy: '#fbf1bd', Dark: '#cdc4dc', Ghost: '#d9d4ee', Undead: '#d4cfe6'
  }
} as const

/** The RO title bar gradient, 16 stops left to right. */
export const titleBarGradient = [
  '#8494CE', '#B5C6DE', '#B5BDE7', '#CED6EF',
  '#CED6EF', '#B5C6EF', '#9CADDE', '#A5BDE7',
  '#9CB5E7', '#BDCEF7', '#ADC6F7', '#CEDEFF',
  '#BDDEF7', '#DEF7FF', '#C6DEF7', '#D6EFFF'
] as const

export const spacing = { xs: 2, sm: 4, md: 8, lg: 12, xl: 16, xxl: 24 } as const

export const radius = { card: 4, chip: 14, sheet: 10 } as const

export const motion = { sheetMs: 150, fadeMs: 100, toastMs: 2500, toastBadMs: 4500 } as const

/** Smallest height of anything the thumb must hit. */
export const minTouch = 44

export type TextKind = 'display' | 'title' | 'heading' | 'body' | 'label' | 'small' | 'number'
export type TextTone = 'normal' | 'muted' | 'good' | 'bad' | 'info' | 'onDark'

export const textSizes: Record<TextKind, { fontSize: number; lineHeight: number; bold: boolean }> = {
  display: { fontSize: 20, lineHeight: 26, bold: true },
  title: { fontSize: 16, lineHeight: 22, bold: true },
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
  onDark: colors.white
}
