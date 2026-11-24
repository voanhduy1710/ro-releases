import { assetIndex } from '../../data/asset-index.ts'
import type { Gender, SheetRef } from '../../data/asset-lookup.ts'

/**
 * The index makes a new `SheetRef` on every lookup. The scene asks for the same few sheets on every render, so they
 * are kept here: the same object back means the canvas can see nothing changed.
 */
const known = new Map<string, SheetRef | null>()

function remembered(key: string, make: () => SheetRef | null): SheetRef | null {
  if (!known.has(key)) known.set(key, make())
  return known.get(key) ?? null
}

export const monsterSheetOf = (aegisName: string): SheetRef | null => remembered(`mob:${aegisName}`, () => assetIndex.monsterSheet(aegisName))

/** The body in clothes dye `color` (stage 6 Task 8); a dye without art draws the body's own colours. */
export const bodySheetOf = (job: string, gender: Gender, color = 0): SheetRef | null =>
  remembered(`body:${job}:${gender}:${color}`, () => assetIndex.bodySheet(job, gender, color))

/** The head in hair dye `color`; a dye without art draws the head's own colours. */
export const headSheetOf = (style: number, gender: Gender, color = 0): SheetRef | null =>
  remembered(`head:${style}:${gender}:${color}`, () => assetIndex.headSheet(style, gender, color))
