// Readable map names, written by hand because the client's name table is not extracted. A map code is a prefix
// and a number (`pay_dun00`); the prefix says which place it is and how the number reads.

/** How the number after the prefix reads: "Field 08", "F3" (floor), "B2" (basement), or just " 2". */
type Numbering = 'field' | 'floor' | 'basement' | 'plain'

/** `from` is added to the number first: Payon Cave starts at `pay_dun00`, which is floor 1. */
type Rule = readonly [prefix: string, name: string, numbering: Numbering, from?: number]

const rules: readonly Rule[] = [
  // Fields: the number stays as the map has it (two digits).
  ['prt_fild', 'Prontera Field', 'field'],
  ['gef_fild', 'Geffen Field', 'field'],
  ['pay_fild', 'Payon Field', 'field'],
  ['moc_fild', 'Morocc Field', 'field'],
  ['ra_fild', 'Rachel Field', 'field'],
  ['yuno_fild', 'Juno Field', 'field'],
  ['ein_fild', 'Einbroch Field', 'field'],
  ['cmd_fild', 'Comodo Field', 'field'],
  ['ve_fild', 'Veins Field', 'field'],
  ['hu_fild', 'Hugel Field', 'field'],
  ['um_fild', 'Umbala Field', 'field'],
  ['spl_fild', 'Splendide Field', 'field'],
  ['man_fild', 'Manuk Field', 'field'],
  ['lhz_fild', 'Lighthalzen Field', 'field'],
  ['gon_fild', 'Gonryun Field', 'field'],
  ['nif_fild', 'Niflheim Field', 'field'],
  ['mosk_fild', 'Moscovia Field', 'field'],
  ['lou_fild', 'Louyang Field', 'field'],
  ['ayo_fild', 'Ayothaya Field', 'field'],
  ['ama_fild', 'Amatsu Field', 'field'],
  ['xmas_fild', 'Lutie Field', 'field'],
  ['mjolnir_', 'Mjolnir Field', 'field'],
  // Dungeons and towers.
  ['pay_dun', 'Payon Cave', 'floor', 1],
  ['iz_dun', 'Byalan Dungeon', 'floor', 1],
  ['gef_dun', 'Geffen Dungeon', 'floor', 1],
  ['prt_sewb', 'Prontera Culvert', 'basement'],
  ['prt_maze', 'Prontera Labyrinth', 'floor'],
  ['in_sphinx', 'Sphinx', 'floor'],
  ['moc_pryd', 'Pyramid', 'floor'],
  ['alde_dun', 'Clock Tower', 'basement'],
  ['c_tower', 'Clock Tower', 'floor'],
  ['orcsdun', 'Orc Dungeon', 'floor'],
  ['anthell', 'Ant Hell', 'floor'],
  ['mjo_dun', 'Mjolnir Cave', 'floor'],
  ['tur_dun', 'Turtle Island Dungeon', 'floor'],
  ['gld_dun', 'Guild Dungeon', 'floor'],
  ['mag_dun', 'Magma Dungeon', 'floor'],
  ['ama_dun', 'Amatsu Dungeon', 'floor'],
  ['gon_dun', 'Gonryun Dungeon', 'floor'],
  ['um_dun', 'Umbala Dungeon', 'floor'],
  ['lou_dun', 'Louyang Dungeon', 'floor'],
  ['ayo_dun', 'Ayothaya Dungeon', 'floor'],
  ['ein_dun', 'Einbroch Mine', 'floor'],
  ['lhz_dun', 'Bio Laboratory', 'floor'],
  ['kh_dun', 'Kiehl Dungeon', 'floor'],
  ['kh_kiehl', 'Kiehl Dungeon', 'floor'],
  ['mosk_dun', 'Moscovia Cave', 'floor'],
  ['schg_dun', 'Schwartzwald Dungeon', 'floor'],
  ['arug_dun', 'Arunafeltz Dungeon', 'floor'],
  ['nyd_dun', 'Nidhogg Dungeon', 'floor'],
  ['ice_dun', 'Ice Cave', 'floor'],
  ['thor_v', 'Thor Volcano', 'floor'],
  ['xmas_dun', 'Lutie Cave', 'floor'],
  ['beach_dun', 'Beach Dungeon', 'floor'],
  ['treasure', 'Treasure Island', 'floor'],
  ['gefenia', 'Gefenia', 'floor'],
  ['juperos_', 'Juperos', 'floor'],
  ['abyss_', 'Abyss Lake', 'floor'],
  ['tha_t', 'Thanatos Tower', 'floor'],
  ['odin_tem', 'Odin Temple', 'floor'],
  ['ra_san', 'Rachel Sanctuary', 'floor'],
  ['abbey', 'Cursed Abbey', 'floor'],
  // Glast Heim.
  ['gl_cas', 'Glast Heim Castle', 'floor'],
  ['gl_knt', 'Glast Heim Chivalry', 'floor'],
  ['gl_sew', 'Glast Heim Culvert', 'floor'],
  ['gl_dun', 'Glast Heim Abyss', 'floor'],
  ['gl_prison', 'Glast Heim Prison', 'floor'],
  // Quest rooms and arenas.
  ['que_qsch', 'Quest Room School', 'plain'],
  ['que_qaru', 'Quest Room Aru', 'plain'],
  ['pvp_n_8-', 'PvP Arena', 'plain']
]

/** Maps whose code has no number, or whose name does not follow its prefix: towns, single rooms, training grounds. */
const exceptions: Readonly<Record<string, string>> = {
  'new_1-1': 'Training Grounds Entrance',
  'new_1-2': 'Training Grounds Academy',
  'new_1-3': 'Training Ground 1',
  'new_1-4': 'Training Grounds Exit',
  'new_2-3': 'Training Ground 2',
  'new_3-3': 'Training Ground 3',
  'new_4-3': 'Training Ground 4',
  'new_5-3': 'Training Ground 5',
  gl_church: 'Glast Heim Church',
  gl_chyard: 'Glast Heim Churchyard',
  gl_step: 'Glast Heim Steps',
  gl_in01: 'Glast Heim Inside',
  glast_01: 'Glast Heim Entrance',
  gl_prison: 'Glast Heim Prison',
  jupe_core: 'Juperos Core',
  niflheim: 'Niflheim',
  nameless_n: 'Nameless Island',
  jawaii: 'Jawaii',
  jawaii_in: 'Jawaii Inn',
  yggdrasil01: 'Yggdrasil Dungeon',
  job_sword1: 'Swordman Test Room',
  job_thief1: 'Thief Test Room',
  job_monk: 'Monk Test Room',
  mosk_que: 'Moscovia Quest Room',
  sec_in02: 'Secret Room',
  payon_in02: 'Payon House',
  que_sign02: 'Sign Quest Room',
  lhz_in01: 'Lighthalzen House',
  // Towns.
  prontera: 'Prontera',
  geffen: 'Geffen',
  payon: 'Payon',
  morocc: 'Morocc',
  alberta: 'Alberta',
  izlude: 'Izlude',
  aldebaran: 'Al De Baran',
  comodo: 'Comodo',
  yuno: 'Juno',
  amatsu: 'Amatsu',
  gonryun: 'Gonryun',
  umbala: 'Umbala',
  louyang: 'Louyang',
  ayothaya: 'Ayothaya',
  einbroch: 'Einbroch',
  einbech: 'Einbech',
  lighthalzen: 'Lighthalzen',
  hugel: 'Hugel',
  rachel: 'Rachel',
  veins: 'Veins',
  moscovia: 'Moscovia',
  xmas: 'Lutie',
  brasilis: 'Brasilis',
  moc_ruins: 'Morocc Ruins',
  pay_arche: 'Payon Archer Village'
}

function numbered(name: string, numbering: Numbering, digits: string, from: number): string {
  if (digits === '') return name
  const number = Number(digits) + from
  switch (numbering) {
    case 'field':
      return `${name} ${digits}`
    case 'floor':
      return `${name} F${number}`
    case 'basement':
      return `${name} B${number}`
    case 'plain':
      return `${name} ${number}`
  }
}

/** The readable name for a map code, or null when the table has nothing for it. */
export function readableMapName(code: string): string | null {
  if (Object.hasOwn(exceptions, code)) return exceptions[code] ?? null
  const match = /^(.*?)(\d*)$/.exec(code)
  const prefix = match?.[1] ?? code
  const digits = match?.[2] ?? ''
  const rule = rules.find(([start]) => start === prefix)
  if (rule === undefined) return null
  const [, name, numbering, from = 0] = rule
  return numbered(name, numbering, digits, from)
}
