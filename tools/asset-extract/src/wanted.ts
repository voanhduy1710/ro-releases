import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { gameDataDir, referenceDir } from './paths.ts'

/** Something the game needs art for. `id` is missing when the name was typed on the command line. */
export interface Wanted {
  id?: number
  aegisName: string
}

export interface WantedList {
  entries: Wanted[]
  /** Where the list came from, for the report. */
  source: string
}

/** Monsters to extract: `--names`, else the imported game data, else the reference's Pre-Renewal monster file. */
export function wantedMonsters(names: readonly string[] | undefined): WantedList {
  return (
    fromNames(names) ??
    fromGameData('mobs.json') ??
    fromReference([join(referenceDir, 'db/pre-re/mob_db.yml')], 'reference db/pre-re/mob_db.yml')
  )
}

/** Items to extract: `--names` (names or ids), else the imported game data, else the reference's item files. */
export function wantedItems(names: readonly string[] | undefined): WantedList {
  if (names) {
    const entries = names.map((name): Wanted => (/^\d+$/.test(name) ? { id: Number(name), aegisName: name } : { aegisName: name }))
    return { entries, source: '--names' }
  }
  const directory = join(referenceDir, 'db/pre-re')
  const referenceFiles = existsSync(directory)
    ? readdirSync(directory)
        .filter((file) => /^item_db_\w+\.yml$/.test(file))
        .map((file) => join(directory, file))
    : []
  return fromGameData('items.json') ?? fromReference(referenceFiles, 'reference db/pre-re/item_db_*.yml')
}

/**
 * Skills that sit in some job's tree (the only ones a player can learn), by id and internal name. Empty when the
 * imported game data does not exist: skill icons are then simply not wanted.
 */
export function wantedSkills(): Wanted[] {
  const skills = fromGameData('skills.json')
  const treesPath = join(gameDataDir, 'skill-trees.json')
  if (!skills || !existsSync(treesPath)) return []
  const trees = JSON.parse(readFileSync(treesPath, 'utf8')) as { skills: { skillId: number }[] }[]
  const inTree = new Set(trees.flatMap((tree) => tree.skills.map((skill) => skill.skillId)))
  return skills.entries.filter((skill) => skill.id !== undefined && inTree.has(skill.id))
}

function fromNames(names: readonly string[] | undefined): WantedList | undefined {
  return names && { entries: names.map((aegisName) => ({ aegisName })), source: '--names' }
}

function fromGameData(fileName: string): WantedList | undefined {
  const path = join(gameDataDir, fileName)
  if (!existsSync(path)) return undefined
  const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'))
  const records: unknown[] = Array.isArray(parsed) ? parsed : Object.values(parsed as object)
  const entries = records.filter(isWanted).map(({ id, aegisName }) => ({ id, aegisName }))
  if (entries.length === 0) throw new Error(`${path} has no records with "id" and "aegisName"`)
  return { entries, source: `packages/game-data/data/${fileName}` }
}

function isWanted(record: unknown): record is { id: number; aegisName: string } {
  const candidate = record as { id?: unknown; aegisName?: unknown } | null
  return typeof candidate?.id === 'number' && typeof candidate.aegisName === 'string'
}

/**
 * Reads only ids and internal names from rAthena YAML: an `- Id:` line followed by its `AegisName:` line.
 * Commented-out entries are skipped. The full importer lives in tools/data-import.
 */
function fromReference(files: readonly string[], source: string): WantedList {
  const entries: Wanted[] = []
  for (const file of files) {
    if (!existsSync(file)) continue
    const pattern = /^ *- Id: (\d+)\r?\n *AegisName: (\S+)/gm
    for (const match of readFileSync(file, 'utf8').matchAll(pattern)) {
      entries.push({ id: Number(match[1]), aegisName: match[2]! })
    }
  }
  if (entries.length === 0) {
    throw new Error(`no list to extract: run "pnpm data:import", pass --names, or make ${referenceDir} available`)
  }
  return { entries, source }
}
