import type { Job, Stats } from '@ro-idle/game-data'
import { joinParty, partyIsFull, partySnapshot, putPartyWithout, recreateParty } from '../account/party-admin.ts'
import { spendByPlan } from '../character/build-plan.ts'
import { inNewJob } from '../character/in-new-job.ts'
import { countsAsSpent } from '../character/skill-points.ts'
import type { GameData } from '../data/game-data.ts'
import { withFullHpSp } from '../derive/hp-sp.ts'
import { characterOf, putChangedCharacter, refuse, ruleRefusal, unknownCharacter } from '../engine/command-kit.ts'
import type { Command, CommandResult } from '../engine/command-types.ts'
import { changeStack, openDraft, putCharacter, removePiece, storeItem, takeZeny } from '../engine/draft.ts'
import type { Draft } from '../engine/draft.ts'
import { playerFighter } from '../engine/fighter.ts'
import type { GameEvent } from '../fight/events.ts'
import { SKILL } from '../skills/ids.ts'
import type { Character, CharacterId, EquipmentPiece, GameState, JobChange, JobChangePartySnapshot } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import { ANY_SECOND_JOB, REBIRTH_JOB, jobChangeTable } from './job-change-table.ts'
import type { JobChangeRow } from './job-change-table.ts'
import { withQuestSkills } from './quest-skills.ts'

/**
 * Job change quests and Rebirth (stage 5 Task 14). A change is started by a command, which pays the row's items
 * (from the shared storage) and zeny (from the purse) at once; the character then waits out of its party (and
 * goes back to it when the wait ends, see below), and `advance` finishes the change when the game clock reaches
 * `Character.jobChange.readyAtMs`. The wait is game time in the state, so it runs on while the app is closed and
 * survives a save being exported and imported.
 *
 * Owner 2026-12-11: the character keeps its party. It leaves the fight while it waits (`startJobChange`) and is put
 * back in the same party, wherever that party is by then, when the wait ends (`finishJobChanges`); if the party is
 * gone or full it stays out. The place is not kept: others may join meanwhile. A party the character was the only
 * member of is removed when it leaves (empty parties never stay), so its settings are kept in the change
 * (`JobChange.party`) and it is made again under the same id when the wait ends (fix round 1).
 */

/** Something a character lacks for one row of the table. */
export type JobChangeShortfall =
  /** A transcendent job other than the one Rebirth fixed (`need`; null when the character was never reborn). */
  | { kind: 'rebirthPath'; need: string | null }
  | { kind: 'gender'; need: 'Male' | 'Female' }
  | { kind: 'baseLevel'; need: number; have: number }
  | { kind: 'jobLevel'; need: number; have: number }
  /** Basic Skill below 9, for leaving Novice or Novice High (F_CanChangeJob, npc/other/Global_Functions.txt:627). */
  | { kind: 'basicSkill'; need: number; have: number }
  /** Skill points still to spend (npc/jobs/2-1/knight.txt:132 and every 2nd job quest). */
  | { kind: 'skillPoints'; have: number }
  | { kind: 'zeny'; need: number; have: number }
  /** Too few of a hand-in item in the shared storage (pieces worn by someone do not count). */
  | { kind: 'item'; itemId: number; need: number; have: number }

/** One row of the table the character could take from its job, with everything it still lacks (empty: ready). */
export type JobChangeOffer = { row: JobChangeRow; missing: JobChangeShortfall[] }

/** Basic Skill level needed to leave Novice and Novice High (`getskilllv("NV_BASIC") > 8`). */
const BASIC_SKILL_LEVEL = 9

/**
 * Stat points of a Novice High just reborn: 100 (`pc_resetlvl` type 1, reference src/map/pc.cpp:9269-9270), which
 * is the level 1 entry of statpoints.json (48) plus `tuning.transcendentStatPoints` (52). `reborn` works it out
 * from those two; this is the number the reference writes down, for tests and screens.
 */
export const REBIRTH_STAT_POINTS = 100

/** What the Valkyrie gives the reborn (npc/jobs/valkyrie.txt:164-165): Knife (1202) and Cotton Shirt (2302). */
const REBIRTH_GIFTS: readonly string[] = ['Knife_', 'Cotton_Shirt_']

/**
 * The skills the reborn get at level 1: First Aid and Play Dead (`skill "NV_FIRSTAID",1` and `skill
 * "NV_TRICKDEAD",1`, npc/jobs/valkyrie.txt:154-155; the same in `pc_resetlvl`, src/map/pc.cpp:9272-9273).
 */
const REBIRTH_SKILLS: readonly string[] = ['NV_FIRSTAID', 'NV_TRICKDEAD']

/**
 * The rows the character may take from its job right now or later, in table order, each with what it lacks. A
 * character waiting for a change is offered nothing. Without `state` the shared storage and the purse are not
 * looked at, so item and zeny lines are left out.
 */
/** The parts of the state a job change offer reads: the purse and storage, and who wears which piece (review L6). */
export type JobChangeView = Pick<GameState, 'account' | 'characters'>

export function jobChangeRows(character: Character, data: GameData, state?: JobChangeView): JobChangeOffer[] {
  if ((character.jobChange ?? null) !== null) return []
  const table = jobChangeTable(data)
  return table.filter((row) => startsFrom(row, character, data)).map((row) => ({ row, missing: shortfalls(row, character, data, table, state) }))
}

/** Whether the row starts from the character's job. */
function startsFrom(row: JobChangeRow, character: Character, data: GameData): boolean {
  if (row.fromJob !== ANY_SECOND_JOB) return row.fromJob === character.job
  const job = data.job(character.job)
  return job?.stage === 'second' && job.tier === 'normal'
}

/**
 * The transcendent 2nd job a reborn character is bound for: the one that is the reborn form of its old 2nd job
 * (Knight → Lord Knight, valkyrie.txt:148 `ADVJOB = Class + Job_Novice_High`). Null when it was never reborn.
 */
function rebirthTarget(character: Character, data: GameData, table: readonly JobChangeRow[]): Job | null {
  const from = character.rebornFrom ?? null
  if (from === null) return null
  for (const row of table) {
    const job = data.job(row.toJob)
    if (job !== undefined && job.tier === 'transcendent' && job.stage === 'second' && job.baseJob === from) return job
  }
  return null
}

/** A transcendent 1st or 2nd job off the character's fixed path; null when the row is not on that path or is fine. */
function pathShortfall(row: JobChangeRow, character: Character, data: GameData, table: readonly JobChangeRow[]): JobChangeShortfall | null {
  const to = data.job(row.toJob)
  if (to === undefined || to.tier !== 'transcendent' || to.stage === 'novice') return null
  const target = rebirthTarget(character, data, table)
  const need = target === null ? null : to.stage === 'first' ? target.previousJob : target.name
  return need === row.toJob ? null : { kind: 'rebirthPath', need }
}

function shortfalls(
  row: JobChangeRow,
  character: Character,
  data: GameData,
  table: readonly JobChangeRow[],
  state: JobChangeView | undefined
): JobChangeShortfall[] {
  const missing: JobChangeShortfall[] = []
  const path = pathShortfall(row, character, data, table)
  if (path !== null) missing.push(path)
  if (row.gender !== undefined && character.gender !== row.gender) missing.push({ kind: 'gender', need: row.gender })
  if (character.baseLevel < row.minBaseLevel) missing.push({ kind: 'baseLevel', need: row.minBaseLevel, have: character.baseLevel })
  if (character.jobLevel < row.minJobLevel) missing.push({ kind: 'jobLevel', need: row.minJobLevel, have: character.jobLevel })
  if (data.job(row.fromJob)?.stage === 'novice') {
    const basic = character.skills[SKILL.NV_BASIC] ?? 0
    if (basic < BASIC_SKILL_LEVEL) missing.push({ kind: 'basicSkill', need: BASIC_SKILL_LEVEL, have: basic })
  }
  // Rebirth clears the skills anyway; valkyrie.txt asks nothing about skill points.
  if (row.toJob !== REBIRTH_JOB && character.skillPoints > 0) missing.push({ kind: 'skillPoints', have: character.skillPoints })
  if (state === undefined) return missing
  if (state.account.zeny < row.zeny) missing.push({ kind: 'zeny', need: row.zeny, have: state.account.zeny })
  for (const item of row.items) {
    const have = amountInStorage(state, item.itemId)
    if (have < item.amount) missing.push({ kind: 'item', itemId: item.itemId, need: item.amount, have })
  }
  return missing
}

/** Ids of the pieces any character wears. */
function wornPieceIds(state: JobChangeView): Set<string> {
  const worn = new Set<string>()
  for (const character of Object.values(state.characters)) {
    for (const pieceId of Object.values(character.equipment)) if (pieceId !== undefined) worn.add(pieceId)
  }
  return worn
}

/**
 * The pieces of an item nobody wears, plainest first (fewest cards, then lowest refine, then oldest), as a hand-in
 * takes them: a carded piece is never handed in while a plain one is there.
 */
function freePieces(state: JobChangeView, itemId: number): EquipmentPiece[] {
  const worn = wornPieceIds(state)
  return Object.values(state.account.storage.pieces)
    .filter((piece) => piece.itemId === itemId && !worn.has(piece.id))
    .sort((a, b) => a.cards.length - b.cards.length || a.refine - b.refine || Number(a.id.slice(1)) - Number(b.id.slice(1)))
}

/** How many of an item the shared storage holds for a hand-in: the stack, or the pieces nobody wears. */
function amountInStorage(state: JobChangeView, itemId: number): number {
  return (state.account.storage.stacks[itemId] ?? 0) + freePieces(state, itemId).length
}

/** The refusal for the first thing missing; item lines are given all together. */
function refusalFor(state: GameState, character: Character, row: JobChangeRow, missing: readonly JobChangeShortfall[]): CommandResult {
  const firstMissing = missing[0]
  if (firstMissing === undefined) throw new Error('nothing is missing')
  const name = character.name
  switch (firstMissing.kind) {
    case 'rebirthPath':
      return ruleRefusal(state, {
        kind: 'wrongRebirthPath',
        message:
          firstMissing.need === null
            ? `${name} was never reborn, so ${row.toJob} is not open.`
            : `${name} was reborn as a ${String(character.rebornFrom)}; that path leads to ${firstMissing.need}, not ${row.toJob}.`
      })
    case 'gender':
      return ruleRefusal(state, { kind: 'wrongGender', message: `Only ${firstMissing.need.toLowerCase()} characters can become ${row.toJob}.` })
    case 'baseLevel':
      return ruleRefusal(state, { kind: 'baseLevelTooLow', message: `${row.toJob} needs base level ${firstMissing.need}; ${name} is ${firstMissing.have}.` })
    case 'jobLevel':
      return refuse(state, {
        kind: 'jobLevelTooLow',
        need: firstMissing.need,
        have: firstMissing.have,
        message: `${row.toJob} needs job level ${firstMissing.need}; ${name} is ${firstMissing.have}.`
      })
    case 'basicSkill':
      return ruleRefusal(state, { kind: 'basicSkillTooLow', message: `${name} must learn Basic Skill to level ${firstMissing.need} first.` })
    case 'skillPoints':
      return refuse(state, {
        kind: 'unspentSkillPoints',
        skillPoints: firstMissing.have,
        message: `${name} still has ${firstMissing.have} skill points to spend.`
      })
    case 'zeny':
      return refuse(state, {
        kind: 'notEnoughZeny',
        need: firstMissing.need,
        have: firstMissing.have,
        message: `${row.toJob} costs ${firstMissing.need} zeny; the purse holds ${firstMissing.have}.`
      })
    case 'item': {
      const lines = missing.flatMap((line) => (line.kind === 'item' ? [{ itemId: line.itemId, need: line.need, have: line.have }] : []))
      return refuse(state, { kind: 'missingItems', missing: lines, message: `The storage lacks ${lines.length} of the items ${row.toJob} asks for.` })
    }
  }
}

/** Takes a row's items out of the shared storage. The caller has checked that they are there. */
function handIn(draft: Draft, data: GameData, row: JobChangeRow): void {
  for (const item of row.items) {
    const type = data.item(item.itemId)?.type
    if (type !== 'Weapon' && type !== 'Armor') {
      changeStack(draft, item.itemId, -item.amount)
      continue
    }
    for (const piece of freePieces(draft.state, item.itemId).slice(0, item.amount)) removePiece(draft, piece.id)
  }
}

/**
 * `startJobChange` and `rebirth`: checks the row, pays, takes the character out of its party and starts the wait.
 * The party it left is remembered (`JobChange.partyId`, owner 2026-12-11) for its return when the wait ends.
 */
export function startJobChange(state: GameState, data: GameData, command: Extract<Command, { kind: 'startJobChange' }>): CommandResult {
  const character = characterOf(state, command.characterId)
  if (character === undefined) return unknownCharacter(state, command.characterId)
  const toJob: unknown = command.toJob
  if (typeof toJob !== 'string' || data.job(toJob) === undefined) {
    return refuse(state, { kind: 'unknownJob', job: String(toJob), message: `There is no job ${String(toJob)}.` })
  }
  const pending = character.jobChange ?? null
  if (pending !== null) {
    return refuse(state, {
      kind: 'alreadyChanging',
      toJob: pending.toJob,
      readyAtMs: pending.readyAtMs,
      message: `${character.name} is already becoming ${pending.toJob}.`
    })
  }

  const table = jobChangeTable(data)
  const rows = table.filter((row) => row.toJob === toJob)
  if (rows.length === 0) return ruleRefusal(state, { kind: 'noJobChange', message: `No job change leads to ${toJob}.` })
  const row = rows.find((candidate) => startsFrom(candidate, character, data))
  if (row === undefined) return ruleRefusal(state, { kind: 'wrongJob', message: `A ${character.job} cannot become ${toJob}.` })
  const missing = shortfalls(row, character, data, table, state)
  if (missing.length > 0) return refusalFor(state, character, row, missing)

  const draft = openDraft(state)
  if (row.zeny > 0) takeZeny(draft, row.zeny)
  handIn(draft, data, row)
  const atMs = state.clockMs
  const readyAtMs = atMs + row.waitMs
  const events: GameEvent[] = [{ kind: 'jobChangeStarted', atMs, characterId: character.id, toJob, readyAtMs }]

  if (row.waitMs <= 0) {
    finishOne(draft, data, character, toJob, atMs, events)
    return { state: draft.state, error: null, events }
  }
  const party = character.partyId === null ? undefined : state.parties[character.partyId]
  const leaves = tuning.jobChangeAwayDuringWait && party !== undefined
  if (leaves) putPartyWithout(draft, data, party, character.id)
  // Read after the party's fight was written back: it may have changed the character's HP.
  const current = draft.state.characters[character.id] ?? character
  const jobChange: JobChange = party !== undefined && leaves ? { toJob, readyAtMs, partyId: party.id } : { toJob, readyAtMs }
  // Fix round 1: the only member leaving removes the party, so its settings go with the change to make it again.
  if (party !== undefined && leaves && party.members.every((id) => id === character.id)) jobChange.party = partySnapshot(party)
  putCharacter(draft, { ...current, partyId: leaves ? null : current.partyId, jobChange })
  return { state: draft.state, error: null, events }
}

/** The `rebirth` command: `startJobChange` to Novice High. */
export function startRebirth(state: GameState, data: GameData, command: Extract<Command, { kind: 'rebirth' }>): CommandResult {
  return startJobChange(state, data, { kind: 'startJobChange', characterId: command.characterId, toJob: REBIRTH_JOB })
}

const ONE_EACH: Stats = { str: 1, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 }

/**
 * The character after Rebirth (valkyrie.txt:148-155 and `pc_resetlvl` type 1, pc.cpp:9237-9274): Novice High at
 * base and job level 1, no exp, every stat 1 with 100 stat points, no skill point, every skill gone but the quest
 * skills (First Aid and Play Dead are given, valkyrie.txt:154-155 and pc.cpp:9272-9273), all gear off (the pieces
 * stay in the storage) and the Valkyrie's Knife and Cotton Shirt worn. What it carried goes back into the shared
 * storage (a STR 1 Novice High could not carry it), its ammo choice and its statuses are cleared. The build plan
 * is kept. `rebornFrom` remembers the old 2nd job.
 */
function reborn(draft: Draft, data: GameData, character: Character): Character {
  const skills: Character['skills'] = {}
  for (const [id, level] of Object.entries(character.skills)) {
    if (!countsAsSpent(data.skill(Number(id)))) skills[Number(id)] = level
  }
  for (const name of REBIRTH_SKILLS) {
    const skill = data.skillByName(name)
    if (skill !== undefined) skills[skill.id] = Math.max(skills[skill.id] ?? 0, 1)
  }
  for (const [id, amount] of Object.entries(character.carried)) {
    if (amount > 0) storeItem(draft, data, Number(id), amount)
  }
  const equipment: Character['equipment'] = {}
  for (const name of REBIRTH_GIFTS) {
    const item = data.itemByName(name)
    const slot = item?.slotsWorn[0]
    if (item === undefined || slot === undefined || slot === 'accessory') continue
    const pieceId = storeItem(draft, data, item.id, 1)[0]
    if (pieceId !== undefined) equipment[slot] = pieceId
  }
  return {
    ...character,
    job: REBIRTH_JOB,
    baseLevel: 1,
    jobLevel: 1,
    baseExp: 0,
    jobExp: 0,
    stats: { ...ONE_EACH },
    statPoints: (data.statPoints.points[0] ?? 0) + tuning.transcendentStatPoints,
    skillPoints: 0,
    skills,
    equipment,
    carried: {},
    // A Novice High has no bow or gun, so no ammo is any use to it.
    ammo: null,
    statuses: {},
    rebornFrom: character.job
  }
}

/**
 * Finishes one character's job change in the draft: the new job (by the shared job change rule of
 * `character/job-change.ts`, or Rebirth), its quest skills (`withQuestSkills`), the build plan spends what it can,
 * HP and SP are filled.
 */
function finishOne(draft: Draft, data: GameData, character: Character, toJob: string, atMs: number, events: GameEvent[] | null): void {
  const changed = toJob === REBIRTH_JOB ? reborn(draft, data, character) : inNewJob(character, toJob, draft.state, data)
  // The chosen goal is reached (or passed by): the next one is chosen afresh. Left out on a save that never had one.
  const reached = (changed.jobGoal ?? null) === null ? { ...changed, jobChange: null } : { ...changed, jobChange: null, jobGoal: null }
  const planned = spendByPlan(withQuestSkills(reached, data), data).character
  putChangedCharacter(draft, data, withFullHpSp(planned, playerFighter(planned, draft.state, data)))
  events?.push({ kind: 'jobChanged', atMs, characterId: character.id, job: toJob })
}

/**
 * The moment a character's job change is due: its `readyAtMs`, a fraction rounded up to the next whole
 * millisecond (the clock moves in whole ones). Infinity when it has none, or one that is not a number (a state
 * that was never validated); such a change never falls due.
 */
function dueAtOf(character: Character | undefined): number {
  const readyAtMs: unknown = character?.jobChange?.readyAtMs
  return typeof readyAtMs === 'number' && !Number.isNaN(readyAtMs) ? Math.ceil(readyAtMs) : Infinity
}

/** The earliest moment (`readyAtMs`, rounded up) a job change is due by `untilMs`; null when none is. */
export function nextJobChangeAt(state: GameState, untilMs: number): number | null {
  let earliest: number | null = null
  for (const character of Object.values(state.characters)) {
    const dueAt = dueAtOf(character)
    if (dueAt <= untilMs && (earliest === null || dueAt < earliest)) earliest = dueAt
  }
  return earliest
}

/**
 * Whether a table row leads from the character's job (and gender, and Rebirth path for a transcendent job) to
 * `toJob`, which must be a job of the data. Checked again when a change finishes, as a hand-edited save may hold
 * any `toJob`.
 */
function leadsTo(character: Character, toJob: string, data: GameData): boolean {
  if (data.job(toJob) === undefined) return false
  const table = jobChangeTable(data)
  return table.some(
    (row) =>
      row.toJob === toJob &&
      startsFrom(row, character, data) &&
      (row.gender === undefined || row.gender === character.gender) &&
      pathShortfall(row, character, data, table) === null
  )
}

/**
 * Owner 2026-12-11: puts a character whose wait just ended back in the party it left for it (`partyId`, from
 * `JobChange.partyId`), wherever that party is now, with a `jobChangeRejoined` event; joining a party in a fight
 * loses nothing (owner rule 2026-11-30, `joinParty`, the same join as `assignToParty`). A party it was the only
 * member of (`JobChange.party`, fix round 1) was removed when it left and is made again (`recreateParty`), unless a
 * party under that id is already there with room: then it joins that one.
 *
 * When the party is gone and the character holds no snapshot, another member may still be waiting with the party's
 * snapshot (both left for a job change; the last to leave took the snapshot): the party is made again from that
 * snapshot (the lowest character id holding one, when several do), and the snapshot is taken out of that member's
 * change, which keeps its `partyId`, so it simply joins the party when its own wait ends.
 *
 * A party that no longer exists with no snapshot anywhere (it was disbanded or deleted), or one that is full, is not
 * joined: a `jobChangeNotRejoined` event says why and the character stays in no party. Nothing is done for a
 * character with no party to go back to, or one already in a party.
 */
function rejoinParty(draft: Draft, data: GameData, characterId: CharacterId, change: JobChange, atMs: number, events: GameEvent[] | null): void {
  const partyId: unknown = change.partyId
  if (typeof partyId !== 'string') return
  const character = draft.state.characters[characterId]
  if (character === undefined || character.partyId !== null) return
  const party = Object.hasOwn(draft.state.parties, partyId) ? draft.state.parties[partyId] : undefined
  if (party !== undefined && !partyIsFull(party)) {
    joinParty(draft, party, characterId, events)
    events?.push({ kind: 'jobChangeRejoined', atMs, characterId, partyId })
    return
  }
  const snapshot = change.party ?? (party === undefined ? takeSnapshotOfOther(draft, partyId, characterId) : undefined)
  if (snapshot !== undefined) {
    // Made first: `events?.push(...)` would skip making it when no events are collected.
    const madeId = recreateParty(draft, data, snapshot, characterId)
    events?.push({ kind: 'jobChangeRejoined', atMs, characterId, partyId: madeId })
    return
  }
  events?.push({ kind: 'jobChangeNotRejoined', atMs, characterId, partyId, reason: party === undefined ? 'gone' : 'full' })
}

/**
 * The snapshot of party `partyId` held by another character still waiting for a job change (the lowest character id
 * when several hold one), taken out of that character's change; its `partyId` stays, so it joins the party made from
 * the snapshot when its own wait ends. Undefined when nobody holds one.
 */
function takeSnapshotOfOther(draft: Draft, partyId: string, characterId: CharacterId): JobChangePartySnapshot | undefined {
  const holders = Object.keys(draft.state.characters)
    .filter((id) => id !== characterId && draft.state.characters[id]?.jobChange?.party?.id === partyId)
    .sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)) || (a < b ? -1 : a > b ? 1 : 0))
  const holder = holders[0] === undefined ? undefined : draft.state.characters[holders[0]]
  const held = holder?.jobChange
  if (holder === undefined || held === undefined || held === null || held.party === undefined) return undefined
  const { party: snapshot, ...rest } = held
  putCharacter(draft, { ...holder, jobChange: rest })
  return snapshot
}

/**
 * Finishes every job change due by the state's clock, in character id order, each `jobChanged` event at the
 * clock. A change no row of the table leads to (a hand-edited save) is dropped instead: the job stays, nothing is
 * paid back, and a `jobChangeDropped` event says so. Either way the character then goes back to the party it left
 * for the wait (`rejoinParty`, owner 2026-12-11), as its new self (new job, HP and SP full). The state given is not
 * changed; it comes back as it was when nothing was due.
 */
export function finishJobChanges(state: GameState, data: GameData, events: GameEvent[] | null): GameState {
  const due = Object.keys(state.characters)
    .filter((id) => dueAtOf(state.characters[id]) <= state.clockMs)
    .sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)) || (a < b ? -1 : a > b ? 1 : 0))
  if (due.length === 0) return state
  const draft = openDraft(state)
  for (const id of due) {
    const character = draft.state.characters[id]
    const change = character?.jobChange
    if (character === undefined || change === undefined || change === null) continue
    const toJob: unknown = change.toJob
    if (typeof toJob === 'string' && leadsTo(character, toJob, data)) {
      finishOne(draft, data, character, toJob, state.clockMs, events)
    } else {
      putCharacter(draft, { ...character, jobChange: null })
      events?.push({ kind: 'jobChangeDropped', atMs: state.clockMs, characterId: character.id, toJob: String(toJob) })
    }
    rejoinParty(draft, data, character.id, change, state.clockMs, events)
  }
  return draft.state
}

/**
 * `advance` with the job changes that fall due inside the step: the game is stepped (by `step`, the plain
 * `advance`) up to each moment a change is due, the change is finished there, and the rest is stepped, so events
 * stay in time order and the result does not depend on how time is sliced. A character going back to its party
 * (owner 2026-12-11) does so at that moment, and the rest of the step runs with it in the party. Null when no change
 * is due by `untilMs`, and the caller steps as usual.
 */
export function advanceAcrossJobChanges(
  state: GameState,
  data: GameData,
  untilMs: number,
  collectEvents: boolean,
  step: (state: GameState, dtMs: number) => { state: GameState; events: GameEvent[] }
): { state: GameState; events: GameEvent[] } | null {
  if (nextJobChangeAt(state, untilMs) === null) return null
  const events: GameEvent[] = []
  let current = state
  // Each turn either moves the clock on by at least 1 ms (a whole step up to the next due moment, which is a
  // whole number) or finishes or drops at least one change, so the loop ends whatever the state holds; a turn
  // that does neither stops it.
  for (let at = nextJobChangeAt(current, untilMs); at !== null; at = nextJobChangeAt(current, untilMs)) {
    const startMs = current.clockMs
    if (at > current.clockMs) {
      const stepped = step(current, Math.max(1, Math.ceil(at - current.clockMs)))
      current = stepped.state
      for (const e of stepped.events) events.push(e)
    }
    const stepped = current
    current = finishJobChanges(current, data, collectEvents ? events : null)
    if (current === stepped && !(current.clockMs >= startMs + 1)) break
  }
  if (untilMs > current.clockMs) {
    const stepped = step(current, untilMs - current.clockMs)
    current = stepped.state
    for (const e of stepped.events) events.push(e)
  }
  return { state: current, events }
}
