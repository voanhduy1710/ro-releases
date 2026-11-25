import { mkdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { GameDataFiles, Meta } from '@ro-idle/game-data'
import { removeArtless } from './art-exclusions.ts'
import { importCombos } from './combos.ts'
import { importHomunculus, importMercenaries, importPets } from './companions.ts'
import { importArrowCrafting } from './arrows.ts'
import { checkGroupScripts, importItemGroups } from './item-groups.ts'
import { importItems } from './items.ts'
import { importJobs, importSkillTrees, importStatPoints } from './jobs.ts'
import { importMobSkills } from './mob-skills.ts'
import { importMobs } from './mobs.ts'
import type { Reference } from './reference.ts'
import { importRefine } from './refine.ts'
import { Report } from './report.ts'
import { scriptContext } from './script-context.ts'
import { importSkills } from './skills.ts'
import { importStatuses } from './statuses.ts'
import { importElementTable, importSizeTable } from './tables.ts'
import { importWorld } from './world.ts'

export type ImportResult = {
  data: GameDataFiles
  report: Report
  meta: Meta
}

export const REPORT_FILE = 'import-report.json'
export const META_FILE = 'meta.json'

/**
 * Reads the whole reference and builds every data file in memory. Nothing is written here, so a reference file
 * that cannot be read (an `ImportError`) leaves no half-finished output behind.
 */
export function runImport(ref: Reference, now: Date = new Date()): ImportResult {
  const report = new Report()
  const ctx = scriptContext(ref)

  const skills = importSkills(ref, report, ctx.items)
  const items = importItems(ref, report, ctx).items
  const itemGroups = importItemGroups(ref, report, ctx.items)
  checkGroupScripts(items, itemGroups, report)
  const mobs = importMobs(ref, report, ctx.items)
  const mobSkills = importMobSkills(ref, report, ctx.mobs, ctx.skills)
  const world = importWorld(ref, report, ctx.mobs, items)
  const jobs = importJobs(ref)

  const maxLevels = new Map(skills.map((s) => [s.id, s.maxLevel]))
  const overLevel = mobSkills.flatMap((set) => set.skills).filter((s) => s.level > (maxLevels.get(s.skillId) ?? 0))
  report.figure('mobSkillLinesAboveSkillMaxLevel', overLevel.length)

  const data: GameDataFiles = {
    'mobs.json': mobs,
    'mob-skills.json': mobSkills,
    'items.json': items,
    'item-combos.json': importCombos(ref, report, ctx),
    'refine.json': importRefine(ref, report, ctx.items),
    'item-groups.json': itemGroups,
    'arrow-crafting.json': importArrowCrafting(ref, report, ctx.items),
    'maps.json': world.maps,
    'warps.json': world.warps,
    'spawns.json': world.spawns,
    'shops.json': world.shops,
    'jobs.json': jobs.jobs,
    'exp.json': jobs.expTables,
    'statpoints.json': importStatPoints(ref, Math.max(...jobs.jobs.map((j) => j.maxBaseLevel))),
    'skills.json': skills,
    'skill-trees.json': importSkillTrees(ref, report, ctx.skills),
    'element-table.json': importElementTable(ref),
    'size-table.json': importSizeTable(ref),
    'pets.json': importPets(ref, report, ctx),
    'homunculus.json': importHomunculus(ref, report, ctx.items, ctx.skills),
    'mercenaries.json': importMercenaries(ref, report, ctx.skills),
    'statuses.json': importStatuses(ref)
  }

  removeArtless(data, report)

  const counts: Record<string, number> = {}
  for (const [file, content] of Object.entries(data)) if (Array.isArray(content)) counts[file] = content.length
  return { data, report, meta: { referenceCommit: ref.commit(), importedAt: now.toISOString(), counts } }
}

/** Lists go one entry per line, which keeps the files readable and easy to compare between runs. */
function toJson(content: unknown): string {
  if (!Array.isArray(content)) return `${JSON.stringify(content, null, 1)}\n`
  return `[\n${content.map((entry) => JSON.stringify(entry)).join(',\n')}\n]\n`
}

/** Writes every data file, the report and the meta file; returns the size of each file in bytes. */
export function writeImport(outDir: string, result: ImportResult): Record<string, number> {
  mkdirSync(outDir, { recursive: true })
  const files: Record<string, unknown> = {
    ...result.data,
    [REPORT_FILE]: result.report.toJson(),
    [META_FILE]: result.meta
  }
  const sizes: Record<string, number> = {}
  for (const [file, content] of Object.entries(files)) {
    const path = join(outDir, file)
    writeFileSync(path, toJson(content))
    sizes[file] = statSync(path).size
  }
  return sizes
}
