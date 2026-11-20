/** Vocabulary shared by monsters, items, skills and effects. */

export const RACES = [
  'Formless',
  'Undead',
  'Brute',
  'Plant',
  'Insect',
  'Fish',
  'Demon',
  'Demihuman',
  'Angel',
  'Dragon'
] as const
export type Race = (typeof RACES)[number]

/** Order matters: it is the row / column order of the element table. */
export const ELEMENTS = [
  'Neutral',
  'Water',
  'Earth',
  'Fire',
  'Wind',
  'Poison',
  'Holy',
  'Dark',
  'Ghost',
  'Undead'
] as const
export type Element = (typeof ELEMENTS)[number]

export const SIZES = ['Small', 'Medium', 'Large'] as const
export type Size = (typeof SIZES)[number]

/** A monster's rank. Bosses are immune to status effects and knock-back. Players count as `Normal`. */
export const MONSTER_CLASSES = ['Normal', 'Boss', 'Guardian', 'Battlefield', 'Event'] as const
export type MonsterClass = (typeof MONSTER_CLASSES)[number]

export const STATS = ['str', 'agi', 'vit', 'int', 'dex', 'luk'] as const
export type Stat = (typeof STATS)[number]

export type Stats = Record<Stat, number>
