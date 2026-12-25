import type { Skill } from '@ro-idle/game-data'
import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { advance } from '../engine/advance.ts'
import { addCharacter, debugGame, farmAt, play } from '../engine/test-kit.ts'
import '../skills/all.ts'
import { skillHandler } from '../skills/registry.ts'
import { skillTest } from '../skills/testkit.ts'
import type { Encounter, SkillRule } from '../state/types.ts'
import { hasStatusHandler } from '../statuses/registry.ts'
import { ruleHolds } from './skill-rules.ts'

/**
 * Repair after 0.3.0: "Self lacks MaximizePower" held for ever, because the fight writes that status as "Maximizepower".
 * The hero cast the buff every turn and hardly fought. Here every finished skill whose status the rule editor offers
 * (`statusChoices` in the app) is cast in a real fight by the rule the app makes, and the rule must then be over.
 */
const data = loadTestData()

const WEAPON: Record<string, string> = {
  Super_Novice: 'Mace', Knight: 'Claymore', Lord_Knight: 'Claymore', Crusader: 'Pike', Paladin: 'Pike', Wizard: 'Rod', High_Wizard: 'Rod', Sage: 'Rod', Professor: 'Rod',
  Hunter: 'Bow', Sniper: 'Bow', Bard: 'Violin', Clown: 'Violin', Dancer: 'Rope', Gypsy: 'Rope', Priest: 'Mace', High_Priest: 'Mace', Monk: 'Waghnakh', Champion: 'Waghnakh',
  Blacksmith: 'Axe', Whitesmith: 'Axe', Alchemist: 'Axe', Creator: 'Axe', Assassin: 'Katar', Assassin_Cross: 'Katar', Rogue: 'Main_Gauche', Stalker: 'Main_Gauche'
}
const CALL_SPIRITS = { MO_CALLSPIRITS: 5 }
const CART = { MC_PUSHCART: 10 }
/** What a skill needs besides its job's weapon: other gear, other skills, skills cast before it, the spell chosen for it. */
const NEEDS: Record<string, { gear?: string[]; skills?: Record<string, number>; first?: string[]; chosen?: string; partner?: true; ammo?: string }> = {
  CR_AUTOGUARD: { gear: ['Sword', 'Guard'] },
  CR_REFLECTSHIELD: { gear: ['Sword', 'Guard'] },
  CR_DEFENDER: { gear: ['Sword', 'Guard'] },
  CR_SHRINK: { gear: ['Sword', 'Guard'], skills: { CR_AUTOGUARD: 10 }, first: ['CR_AUTOGUARD'] },
  CR_SPEARQUICKEN: { gear: ['Lance'] },
  SA_AUTOSPELL: { skills: { MG_FIREBOLT: 10, MG_COLDBOLT: 10 }, chosen: 'MG_FIREBOLT' },
  MO_STEELBODY: { skills: CALL_SPIRITS, first: ['MO_CALLSPIRITS'] },
  MO_BLADESTOP: { skills: CALL_SPIRITS, first: ['MO_CALLSPIRITS'] },
  MO_EXPLOSIONSPIRITS: { skills: CALL_SPIRITS, first: ['MO_CALLSPIRITS'] },
  SN_SIGHT: { ammo: 'Arrow' },
  SN_WINDWALK: { ammo: 'Arrow' },
  CG_LONGINGFREEDOM: { skills: { BD_SIEGFRIED: 5 }, first: ['BD_SIEGFRIED'], partner: true },
  WS_CARTBOOST: { skills: CART },
  AM_CP_SHIELD: { gear: ['Axe', 'Guard'] },
  AM_CP_HELM: { gear: ['Axe', 'Cap'] }
}
/** Skills whose status goes on monsters or on nobody, so a rule for oneself or an ally never fits them. */
const NOT_ON_THE_PARTY = new Set([
  // Its status goes on monsters: there the rule is "Target lacks status". Scream and Frost Joker may hit a member by chance.
  'AL_CRUCIS', 'CR_GRANDCROSS', 'WZ_FROSTNOVA', 'BD_LULLABY', 'BD_RICHMANKIM', 'BD_ETERNALCHAOS', 'BD_ROKISWEIL', 'DC_SCREAM', 'BA_FROSTJOKER', 'DC_DONTFORGETME', 'CH_TIGERFIST', 'RG_RAID',
  // It cures the status named in the data.
  'PR_STRECOVERY',
  // It repeats the last song; the status is the one of performing.
  'BD_ENCORE'
])

const partnerJob = (job: string): string => (job === 'Bard' || job === 'Clown' ? 'Dancer' : 'Bard')
const genderOf = (job: string): 'Male' | 'Female' => (job === 'Dancer' || job === 'Gypsy' ? 'Female' : 'Male')

/** Each finished skill for oneself or an ally whose status the rule editor offers, with the first job that has it. */
function buffSkills(): { skill: Skill; job: string; status: string }[] {
  const found = new Map<number, { skill: Skill; job: string; status: string }>()
  for (const job of Object.keys(WEAPON)) {
    for (const { skillId } of data.skillTree(job)?.skills ?? []) {
      const skill = data.skill(skillId)!
      if (found.has(skillId) || skillHandler(skillId) === undefined || skill.status === null || !hasStatusHandler(skill.status)) continue
      if (skill.targetType === 'Self' || skill.targetType === 'Support') found.set(skillId, { skill, job, status: skill.status })
    }
  }
  return [...found.values()]
}

const idOf = (name: string): number => data.skillByName(name)!.id

/** One minute of a hero with the rule and a Knight; says who had the status, and whose rule still held then. */
function castByRule({ skill, job, status }: { skill: Skill; job: string; status: string }, on: 'selfLacksStatus' | 'allyLacksStatus'): { casts: number; fights: number; had: string[]; stillHolds: string[] } {
  const needs = NEEDS[skill.aegisName] ?? {}
  const own = { ...needs.skills, [skill.aegisName]: skill.maxLevel }
  let built = addCharacter(debugGame(), data, { job, gender: genderOf(job), baseLevel: 90, jobLevel: 50, stats: { str: 60, vit: 60, int: 60, dex: 60 }, gear: needs.gear ?? [WEAPON[job]!], skills: own, ...(needs.ammo === undefined ? {} : { ammo: needs.ammo }) })
  built = addCharacter(built.state, data, { job: 'Knight', baseLevel: 90, jobLevel: 50, stats: { str: 80, vit: 80 }, gear: ['Claymore'] })
  let state = play(built.state, data, { kind: 'assignToParty', characterId: 'c2', partyId: 'p1' }, { kind: 'debugGiveZeny', amount: 1_000_000 })
  if (skill.flags.includes('IsEnsemble') || needs.partner === true) {
    const partner = partnerJob(job)
    state = addCharacter(state, data, { job: partner, gender: genderOf(partner), baseLevel: 90, jobLevel: 50, stats: { vit: 60 }, gear: [WEAPON[partner]!], skills: own }).state
    state = play(state, data, { kind: 'assignToParty', characterId: 'c3', partyId: 'p1' })
  }
  for (const { itemId } of skill.requires.items) {
    state = play(state, data, { kind: 'debugGiveItem', itemId, amount: 50 }, { kind: 'carryItem', characterId: 'c1', itemId, amount: 20 })
  }
  const buff: SkillRule = { id: 'buff', when: { kind: on, status }, then: { kind: 'skill', skillId: skill.id, level: skill.maxLevel, ...(needs.chosen === undefined ? {} : { selectedSkillId: idOf(needs.chosen) }) } }
  const first = (needs.first ?? []).map((name): SkillRule => ({ id: name, when: { kind: 'always' }, then: { kind: 'skill', skillId: idOf(name), level: own[name]! } }))
  // A rule for a skill that needs a running song would take every turn before the song's own rule.
  const rules = needs.partner === true ? [...first, buff] : [buff, ...first]
  state = farmAt(play(state, data, { kind: 'setSkillRules', characterId: 'c1', rules }), data, 'orcsdun01')
  let casts = 0
  let fights = 0
  const had = new Set<string>()
  const stillHolds = new Set<string>()
  for (let second = 0; second < 60; second++) {
    const result = advance(state, data, 1000, ['p1'])
    state = result.state
    casts += result.events.filter((event) => event.kind === 'skillUsed' && event.sourceId === 'c1' && event.skillId === skill.id).length
    fights += result.events.filter((event) => event.kind === 'encounterStart').length
    const fight = state.parties.p1!.encounter
    for (const fighter of fight?.players ?? []) {
      const written = Object.keys(fighter.statuses).find((name) => name.toLowerCase() === status.toLowerCase())
      if (written === undefined) continue
      had.add(written)
      const alone: Encounter = { ...fight!, players: [fighter] }
      for (const kind of ['selfLacksStatus', 'allyLacksStatus'] as const) if (ruleHolds({ kind, status }, fighter, alone, data)) stillHolds.add(`${kind} ${status}, while the fight says ${written}`)
    }
  }
  return { casts, fights, had: [...had], stillHolds: [...stillHolds] }
}

describe('the buff rule the app offers is over once the buff is there', () => {
  const skills = buffSkills()

  it('looks at every finished skill that gives the party a status', () => {
    expect(skills.length).toBeGreaterThan(80)
    for (const name of [...NOT_ON_THE_PARTY, ...Object.keys(NEEDS)]) expect(skills.map(({ skill }) => skill.aegisName), name).toContain(name)
  })

  it.each(skills.filter(({ skill }) => !NOT_ON_THE_PARTY.has(skill.aegisName)).map((one) => [one.skill.aegisName, one] as const))('%s', (_, one) => {
    const { casts, had, stillHolds } = castByRule(one, one.skill.targetType === 'Support' ? 'allyLacksStatus' : 'selfLacksStatus')
    expect(casts).toBeGreaterThan(0)
    expect(had, 'the buff must have been seen in the fight').not.toEqual([])
    expect(stillHolds).toEqual([])
  })

  it('Maximize Power is cast once and stays on, instead of on and off every turn', () => {
    const one = skills.find(({ skill }) => skill.aegisName === 'BS_MAXIMIZE')!
    expect(castByRule(one, 'selfLacksStatus').casts).toBeLessThanOrEqual(2)
  })

  it('"Ally lacks Marionette" is cast once in a fight, as a second cast takes the lent stats back', () => {
    const one = skills.find(({ skill }) => skill.aegisName === 'CG_MARIONETTE')!
    const { casts, fights } = castByRule(one, 'allyLacksStatus')
    expect(casts).toBeGreaterThan(0)
    expect(casts).toBeLessThanOrEqual(fights)
  })
})

it('a rule of an old save works with either spelling of a status', () => {
  const f = skillTest({ job: 'Knight' })
  for (const name of new Set(buffSkills().map(({ status }) => status))) {
    const spellings = [name, name.charAt(0).toUpperCase() + name.slice(1).toLowerCase(), name.toLowerCase()]
    for (const written of spellings) {
      const fighter = { ...f.player, statuses: { [written]: { level: 1, endsAtMs: 1_000 } } }
      const alone: Encounter = { ...f.enc, players: [fighter] }
      for (const status of spellings) {
        for (const kind of ['selfLacksStatus', 'allyLacksStatus'] as const) expect(ruleHolds({ kind, status }, fighter, alone, data), `${kind} ${status}, written ${written}`).toBe(false)
      }
      expect(ruleHolds({ kind: 'selfLacksStatus', status: name }, { ...fighter, statuses: {} }, alone, data)).toBe(true)
    }
  }
})
