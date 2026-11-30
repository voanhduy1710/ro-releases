import type { GameData } from '../data/game-data.ts'
import { REBIRTH_JOB } from './job-change-table.ts'

/**
 * Where each job is taken up (owner's start of the game, 2026-11-30, point 6): choosing a job sends the character to
 * the town of that job's guild, as Hanson does at the end of the training grounds (npc/pre-re/jobs/novice/novice.txt:
 * 3376 izlude_in, 3448 geffen_in, 3519 alberta_in, 3587 moc_ruins, 3656 payon_in02, 3728 prt_church).
 *
 * `npcMap` is the map of the NPC that changes the job in the reference (file:line of its script); `town` is the
 * game town the party is sent to. For the six 1st jobs it is the town the owner named (Swordman Izlude, Mage Geffen,
 * Archer Payon, Acolyte Prontera, Merchant Alberta, Thief Morroc); for the rest it is the town with the fewest maps
 * to the NPC's map (ties: the city the guild belongs to). The High 1st jobs are changed by the same NPCs as the 1st
 * jobs; every transcendent 2nd job and Rebirth by the Valkyrie's hall, entered from Juno (warps yuno_in02 → valkyrie).
 */
export type JobGuild = { npcMap: string; town: string; source: string }

const PRE = 'npc/pre-re/jobs/1-1'
const VALKYRIE: JobGuild = { npcMap: 'valkyrie', town: 'yuno', source: 'npc/jobs/valkyrie.txt:43' }

const GUILDS: Readonly<Record<string, JobGuild>> = {
  Swordman: { npcMap: 'izlude_in', town: 'izlude', source: `${PRE}/swordman.txt:40` },
  Mage: { npcMap: 'geffen_in', town: 'geffen', source: `${PRE}/mage.txt:28` },
  Archer: { npcMap: 'payon_in02', town: 'payon', source: `${PRE}/archer.txt:27` },
  Acolyte: { npcMap: 'prt_church', town: 'prontera', source: `${PRE}/acolyte.txt:33` },
  Merchant: { npcMap: 'alberta_in', town: 'alberta', source: `${PRE}/merchant.txt:34` },
  Thief: { npcMap: 'moc_prydb1', town: 'morocc', source: `${PRE}/thief.txt:25` },

  Knight: { npcMap: 'prt_in', town: 'prontera', source: 'npc/jobs/2-1/knight.txt:45' },
  Crusader: { npcMap: 'prt_castle', town: 'prontera', source: 'npc/pre-re/jobs/2-2/crusader.txt:12' },
  Wizard: { npcMap: 'gef_tower', town: 'geffen', source: 'npc/jobs/2-1/wizard.txt:32' },
  Sage: { npcMap: 'yuno_in02', town: 'yuno', source: 'npc/jobs/2-2/sage.txt:32' },
  Hunter: { npcMap: 'hu_in01', town: 'hugel', source: 'npc/jobs/2-1/hunter.txt:81' },
  Bard: { npcMap: 'comodo', town: 'comodo', source: 'npc/jobs/2-2/bard.txt:30' },
  Dancer: { npcMap: 'job_duncer', town: 'comodo', source: 'npc/jobs/2-2/dancer.txt:413' },
  Priest: { npcMap: 'prt_church', town: 'prontera', source: 'npc/jobs/2-1/priest.txt:35' },
  Monk: { npcMap: 'monk_in', town: 'prontera', source: 'npc/jobs/2-2/monk.txt:326' },
  Blacksmith: { npcMap: 'ein_in01', town: 'einbroch', source: 'npc/jobs/2-1/blacksmith.txt:46' },
  Alchemist: { npcMap: 'alde_alche', town: 'aldebaran', source: 'npc/jobs/2-2/alchemist.txt:1592' },
  Assassin: { npcMap: 'in_moc_16', town: 'morocc', source: 'npc/jobs/2-1/assassin.txt:50' },
  Rogue: { npcMap: 'in_rogue', town: 'morocc', source: 'npc/jobs/2-2/rogue.txt:57' },

  [REBIRTH_JOB]: VALKYRIE,
  Swordman_High: { npcMap: 'izlude_in', town: 'izlude', source: `${PRE}/swordman.txt:40` },
  Mage_High: { npcMap: 'geffen_in', town: 'geffen', source: `${PRE}/mage.txt:28` },
  Archer_High: { npcMap: 'payon_in02', town: 'payon', source: `${PRE}/archer.txt:27` },
  Acolyte_High: { npcMap: 'prt_church', town: 'prontera', source: `${PRE}/acolyte.txt:33` },
  Merchant_High: { npcMap: 'alberta_in', town: 'alberta', source: `${PRE}/merchant.txt:34` },
  Thief_High: { npcMap: 'moc_prydb1', town: 'morocc', source: `${PRE}/thief.txt:25` },

  Lord_Knight: { ...VALKYRIE, source: 'npc/jobs/2-1a/LordKnight.txt:18' },
  Paladin: { ...VALKYRIE, source: 'npc/jobs/2-2a/Paladin.txt:18' },
  High_Wizard: { ...VALKYRIE, source: 'npc/jobs/2-1a/HighWizard.txt:18' },
  Professor: { ...VALKYRIE, source: 'npc/jobs/2-2a/Professor.txt:18' },
  Sniper: { ...VALKYRIE, source: 'npc/jobs/2-1a/Sniper.txt:18' },
  Clown: { ...VALKYRIE, source: 'npc/jobs/2-2a/Clown.txt:20' },
  Gypsy: { ...VALKYRIE, source: 'npc/jobs/2-2a/Gypsy.txt:18' },
  High_Priest: { ...VALKYRIE, source: 'npc/jobs/2-1a/HighPriest.txt:18' },
  Champion: { ...VALKYRIE, source: 'npc/jobs/2-2a/Champion.txt:18' },
  Whitesmith: { ...VALKYRIE, source: 'npc/jobs/2-1a/WhiteSmith.txt:18' },
  Creator: { ...VALKYRIE, source: 'npc/jobs/2-2a/Creator.txt:19' },
  Assassin_Cross: { ...VALKYRIE, source: 'npc/jobs/2-1a/AssassinCross.txt:18' },
  Stalker: { ...VALKYRIE, source: 'npc/jobs/2-2a/Stalker.txt:18' }
}

/** The guild of a job a character can change to; undefined for a job no change leads to (Novice). */
export function jobGuild(toJob: string, data?: GameData): JobGuild | undefined {
  if (data !== undefined && data.job(toJob) === undefined) return undefined
  return Object.hasOwn(GUILDS, toJob) ? GUILDS[toJob] : undefined
}

/** Every job with a guild, for tests and reports. */
export function jobsWithGuild(): readonly string[] {
  return Object.keys(GUILDS)
}
