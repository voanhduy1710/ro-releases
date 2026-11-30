import { buildPlanPresetIds, buildPlanPresets, tuning, type BuildPlanPresetId, type Command, type CommandError } from '@ro-idle/game-core'
import type { AssetIndex, Gender } from '../../data/asset-lookup.ts'

// The rules of the character creation form, with no React in them so tests can run them.

/** The hair styles the extractor made heads for; the engine accepts 0 to 999 but only these have art. */
export const FIRST_HAIR_STYLE = 1
export const LAST_HAIR_STYLE = 31
export const HAIR_STYLE_COUNT = LAST_HAIR_STYLE - FIRST_HAIR_STYLE + 1
/** The hair grid shows this many styles at a time (4 across, 2 down). */
export const HAIRS_PER_PAGE = 8
export const HAIR_PAGE_COUNT = Math.ceil(HAIR_STYLE_COUNT / HAIRS_PER_PAGE)
/** Owner's rule: hair colour stays 0 until dyes arrive in stage 6. */
export const HAIR_COLOR = 0

/** The facings a player sprite has: 0 toward the viewer, 3 and 5 (its mirror) to the side, 4 away. */
const PREVIEW_FACINGS = [0, 3, 4, 5]

/** The name as the engine will see it: composed (one letter per accented letter) and without outer spaces. */
export function cleanName(typed: string): string {
  return typed.normalize('NFC').trim()
}

/** Why the typed name cannot be used, in plain words, or null. Mirrors the engine's limits (1 to `maxNameLength`). */
export function nameProblem(typed: string): string | null {
  const length = cleanName(typed).length
  if (length === 0) return 'Type a name for your character.'
  if (length > tuning.maxNameLength) return `That name has ${length} letters; the most is ${tuning.maxNameLength}.`
  return null
}

/** One style on from `style` (or back, with a negative step), coming round from the last to the first. */
export function cycleHair(style: number, step: number): number {
  const at = style - FIRST_HAIR_STYLE
  return FIRST_HAIR_STYLE + (((at + step) % HAIR_STYLE_COUNT) + HAIR_STYLE_COUNT) % HAIR_STYLE_COUNT
}

/** The grid page (from 0) that shows `style`. */
export function pageOfHair(style: number): number {
  return Math.floor((style - FIRST_HAIR_STYLE) / HAIRS_PER_PAGE)
}

/** One page on from `page` (or back), coming round. */
export function cyclePage(page: number, step: number): number {
  return (((page + step) % HAIR_PAGE_COUNT) + HAIR_PAGE_COUNT) % HAIR_PAGE_COUNT
}

/** The styles on one grid page; the last page has the few that are left. */
export function hairOnPage(page: number): number[] {
  const first = FIRST_HAIR_STYLE + page * HAIRS_PER_PAGE
  const last = Math.min(first + HAIRS_PER_PAGE - 1, LAST_HAIR_STYLE)
  return Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => first + i)
}

/** The next facing for the preview's turn button. */
export function nextFacing(facing: number): number {
  const at = PREVIEW_FACINGS.indexOf(facing)
  return PREVIEW_FACINGS[(at + 1) % PREVIEW_FACINGS.length] ?? 0
}

/** The part of the art lookup the preview needs. */
export type SheetLookup = Pick<AssetIndex, 'bodySheet' | 'headSheet'>

/** The sheets that draw a new character: a Novice's body for the gender, with the chosen hair style's head. */
export function previewSheets(lookup: SheetLookup, gender: Gender, hairStyle: number) {
  return { body: lookup.bodySheet('Novice', gender), head: lookup.headSheet(hairStyle, gender) }
}

/** One row of the build plan picker: the preset's id, its name and what it does. */
export type PresetRow = { id: BuildPlanPresetId; name: string; description: string }

/** The build plan presets, one per first-job path, in the engine's order. */
export function presetRows(): PresetRow[] {
  return buildPlanPresetIds.map((id) => ({ id, name: buildPlanPresets[id].name, description: buildPlanPresets[id].description }))
}

/** Owner decision 2026-11-24: every new character picks a build plan preset at creation. */
export function presetProblem(preset: BuildPlanPresetId | null): string | null {
  return preset === null ? 'Pick a build plan.' : null
}

/**
 * The command that makes the character, with the chosen build plan preset (left out: the engine's empty plan). The
 * owner's start of the game (2026-11-30): every new character starts in the Novice Training Grounds.
 */
export function createCommand(typedName: string, gender: Gender, hairStyle: number, preset?: BuildPlanPresetId | null): Command {
  const command: Command = { kind: 'createCharacter', name: cleanName(typedName), gender, hair: { style: hairStyle, color: HAIR_COLOR }, start: 'trainingGround' }
  return preset === undefined || preset === null ? command : { ...command, buildPlan: preset }
}

/** Where the engine's refusal is shown: under the name field when it is about the name, otherwise at the bottom. */
export function refusalPlace(error: CommandError): 'name' | 'form' {
  return error.kind === 'invalidInput' && error.field === 'name' ? 'name' : 'form'
}

/** The stage 3 plan opens Fight after creation. The Party tab chooses a farming map. */
export function routeAfterCreate(_targetMap: string | null): '/fight' {
  return '/fight'
}

/** True when every character slot of the account has a character in it. */
export function slotsFull(used: number, slots: number): boolean {
  return used >= slots
}
