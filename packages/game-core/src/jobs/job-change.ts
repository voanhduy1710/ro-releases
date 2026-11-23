import type { GameData } from '../data/game-data.ts'
import { countsAsSpent } from '../character/skill-points.ts'
import type { CommandError } from '../engine/command-types.ts'
import { hasSkillHandler } from '../skills/registry.ts'
import { SKILL } from '../skills/ids.ts'
import type { Character, GameState, ItemInstanceId } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import { ANY_SECOND_JOB, HIGH_NOVICE, jobChangeRow, jobChangeTable } from './job-change-table.ts'
import type { JobChangeRow } from './job-change-table.ts'

/** Basic Skill a Novice (or High Novice) needs to leave (F_CanChangeJob, npc/other/Global_Functions.txt:626-628). */
const BASIC_SKILL_LEVEL = 9
/** Stat points of a reborn High Novice: pc_resetlvl type 1 (pc.cpp:9262-9263), "not 88". */
const REBORN_STAT_POINTS = 100

/** Whether the row's path leads on from where the character stands (job, gender, the reborn's ADVJOB). */
function onPath(character: Character, row: JobChangeRow, data: GameData): boolean {
  const from = data.job(character.job)
  const to = data.job(row.toJob)
  if (from === undefined || to === undefined) return false
  if (row.fromJob === ANY_SECOND_JOB) return from.stage === 'second' && from.tier === 'normal'
  if (row.fromJob !== character.job) return false
  if (to.tier !== 'transcendent') return true
  // valkyrie.txt:148-150 memos the target; the job NPCs compare against it (1-1/swordman.txt:42, LordKnight.txt:39).
  const advanced = character.advancedJob ?? null
  if (advanced === null) return false
  if (to.stage === 'second') return advanced === row.toJob
  return data.job(advanced)?.firstJob === to.firstJob
}

function genderFits(character: Character, row: JobChangeRow): boolean {
  return row.gender === undefined || row.gender === character.gender
}

/**
 * Whether a change to `toJob` is still on this character's path (row, job, gender, ADVJOB); used to drop a waiting
 * change that a save names but that does not fit (`finishJobChanges`).
 */
export function leadsTo(character: Character, toJob: string, data: GameData): boolean {
  const row = jobChangeRow(toJob)
  return row !== undefined && onPath(character, row, data) && genderFits(character, row)
}

/**
 * The jobs this character's path leads to next, in table order: a Novice sees the six 1st jobs, a Swordman Knight
 * and Crusader, a normal 2nd job Rebirth (`Novice_High`), a reborn character only its own transcendent path. Levels,
 * items and zeny are not asked here; `jobChangeRefusal` says what is still missing.
 */
export function jobChangeOptions(character: Character, data: GameData): string[] {
  return jobChangeTable.filter((row) => onPath(character, row, data) && genderFits(character, row)).map((row) => row.toJob)
}

const rule = (name: string, message: string): CommandError => ({ kind: 'rule', rule: name, message })

/** Ids of the pieces of an item in storage that nobody wears; plain ones (no refine, no cards) first, then by id. */
export function freePieces(state: GameState, itemId: number): ItemInstanceId[] {
  const worn = new Set<string>()
  for (const character of Object.values(state.characters)) for (const id of Object.values(character.equipment)) if (id !== undefined) worn.add(id)
  const number = (id: string): number => Number(id.slice(1))
  return Object.values(state.account.storage.pieces)
    .filter((piece) => piece.itemId === itemId && !worn.has(piece.id))
    .sort((a, b) => Number(a.refine > 0 || a.cards.length > 0) - Number(b.refine > 0 || b.cards.length > 0) || number(a.id) - number(b.id))
    .map((piece) => piece.id)
}

/** How many of an item the shared storage can hand in: the stack, or the pieces nobody wears. */
export function handInCount(state: GameState, data: GameData, itemId: number): number {
  const type = data.item(itemId)?.type
  if (type === 'Weapon' || type === 'Armor') return freePieces(state, itemId).length
  return state.account.storage.stacks[itemId] ?? 0
}

/**
 * Why the character cannot start the change to `toJob` now, or null when it can. Checked in this order: a change
 * already waiting, the path, gender, base level, job level, Basic Skill, unspent skill points (knight.txt:132,
 * valkyrie.txt:98), the items, the zeny.
 */
export function jobChangeRefusal(character: Character, toJob: string, state: GameState, data: GameData): CommandError | null {
  const waiting = character.jobChange ?? null
  if (waiting !== null) return rule('alreadyChanging', `${character.name} is already becoming ${waiting.toJob}.`)
  if (typeof toJob !== 'string' || data.job(toJob) === undefined) return { kind: 'unknownJob', job: String(toJob), message: `There is no job ${String(toJob)}.` }
  const row = jobChangeRow(toJob)
  const name = data.job(toJob)?.displayName ?? toJob
  if (row === undefined || !onPath(character, row, data)) return rule('wrongJob', `${character.name} cannot become ${name} from ${character.job}.`)
  if (!genderFits(character, row)) return rule('wrongGender', `Only a ${row.gender === 'Male' ? 'man' : 'woman'} can become ${name}.`)
  if (character.baseLevel < row.minBaseLevel) return rule('levelTooLow', `${name} needs base level ${row.minBaseLevel}.`)
  if (character.jobLevel < row.minJobLevel) return rule('jobLevelTooLow', `${name} needs job level ${row.minJobLevel}.`)
  if ((row.fromJob === 'Novice' || row.fromJob === HIGH_NOVICE) && (character.skills[SKILL.NV_BASIC] ?? 0) < BASIC_SKILL_LEVEL) {
    return rule('basicSkillTooLow', `${name} needs Basic Skill at level ${BASIC_SKILL_LEVEL}.`)
  }
  if (character.skillPoints > 0) return rule('unspentSkillPoints', `${character.name} must spend every skill point first.`)
  const missing = row.items.filter((need) => handInCount(state, data, need.itemId) < need.amount)
  if (missing.length > 0) {
    const list = missing.map((need) => `${need.amount} ${data.item(need.itemId)?.name ?? `item ${need.itemId}`}`).join(', ')
    return rule('missingItems', `${name} needs ${list} in the storage.`)
  }
  if (state.account.zeny < row.zeny) {
    return { kind: 'notEnoughZeny', need: row.zeny, have: state.account.zeny, message: `${name} costs ${row.zeny} zeny.` }
  }
  return null
}

/**
 * Quest skills given although no fight handler is registered for them: they are used outside fights. Arrow
 * Crafting (AC_MAKINGARROW, 147; npc/quests/skills/archer_skills.txt:54, npc/other/Global_Functions.txt:680) is
 * what the `unlockArrow` command asks for (Task 15); it stays unregistered as a combat skill.
 */
const GRANTED_WITHOUT_HANDLER: ReadonlySet<number> = new Set([147])

/**
 * The quest skills of the job's tree, learned free on reaching the job (plan default `questSkillsFree`; the
 * reference gives them by quest or by F_GetPlatinumSkills, npc/other/Global_Functions.txt:664-740, and again on
 * the High 1st job change, npc/pre-re/jobs/1-1/swordman.txt:62-65). Only skills this version can use (with a
 * handler, or listed in `GRANTED_WITHOUT_HANDLER`) are given, and only when the tree entry's prerequisites and
 * base and job levels are met right now. The tree is walked again after each round that granted something, so
 * a quest skill that needs another quest skill comes too, whatever the tree order. A quest skill whose entry asks
 * for a level the character does not yet have is not given later (no quest skill of the data asks for one today).
 */
export function withQuestSkills(character: Character, data: GameData): Character {
  if (!tuning.questSkillsFree) return character
  let skills: Character['skills'] | undefined
  for (let granted = true; granted; ) {
    granted = false
    for (const entry of data.skillTree(character.job)?.skills ?? []) {
      if (!(data.skill(entry.skillId)?.flags.includes('IsQuest') ?? false) || !(hasSkillHandler(entry.skillId) || GRANTED_WITHOUT_HANDLER.has(entry.skillId))) continue
      const known = skills ?? character.skills
      if ((known[entry.skillId] ?? 0) > 0) continue
      if (character.baseLevel < entry.minBaseLevel || character.jobLevel < entry.minJobLevel) continue
      if (entry.requires.some((need) => (known[need.skillId] ?? 0) < need.level)) continue
      skills ??= { ...character.skills }
      skills[entry.skillId] = entry.maxLevel
      granted = true
    }
  }
  return skills === undefined ? character : { ...character, skills }
}

/**
 * The transcendent job a normal 2nd job is reborn toward (valkyrie.txt:148-150: Knight to Lord Knight); undefined
 * for any other job.
 */
export function advancedJobOf(job: string, data: GameData): string | undefined {
  return jobChangeTable.find((row) => {
    const to = data.job(row.toJob)
    return to !== undefined && to.tier === 'transcendent' && to.stage === 'second' && to.baseJob === job
  })?.toJob
}

/**
 * Rebirth as valkyrie.txt:147-155 does it: job High Novice, then pc_resetlvl type 1 (pc.cpp:9244-9267): base and
 * job level 1, exp 0, every stat 1, 100 stat points, no skill points, every skill bought with points forgotten
 * (quest skills kept, "Now ALL quests skills are saved/restored", valkyrie.txt:24). Gear and carried items go back
 * into the storage (the caller moves the carried items), buffs and a copied skill are gone; the build plan, rules
 * and restock lists stay.
 */
export function reborn(character: Character, data: GameData): Character {
  const skills: Character['skills'] = {}
  for (const [id, level] of Object.entries(character.skills)) if (!countsAsSpent(data.skill(Number(id)))) skills[Number(id)] = level
  // pc_resetlvl gives both "platinum" skills to a High Novice (pc.cpp:9264-9266; valkyrie.txt:154-155), whether or
  // not this version has a fight handler for Play Dead.
  for (const name of ['NV_FIRSTAID', 'NV_TRICKDEAD']) {
    const skill = data.skillByName(name)
    if (skill !== undefined) skills[skill.id] = Math.max(skills[skill.id] ?? 0, 1)
  }
  const next: Character = {
    ...character,
    job: HIGH_NOVICE,
    baseLevel: 1,
    jobLevel: 1,
    baseExp: 0,
    jobExp: 0,
    stats: { str: 1, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 },
    statPoints: REBORN_STAT_POINTS,
    skillPoints: 0,
    skills,
    equipment: {},
    carried: {},
    ammo: null,
    statuses: {},
    jobChange: null,
    advancedJob: advancedJobOf(character.job, data) ?? null
  }
  if (next.copiedSkill !== undefined) next.copiedSkill = null
  return withQuestSkills(next, data)
}
