import { describe, expect, it } from 'vitest'
import { companionFighters, mercenaryCombatant, mercenarySkills } from '../companions/combatant.ts'
import { MERCENARY_CONTRACT_MS, mercenaryRow } from '../companions/mercenary.ts'
import { chooseMercenarySkill, mercenaryCaster, mercenaryTurn, mercenaryTurnSkills } from '../companions/mercenary-turn.ts'
import { gameWith, withCharacter, withStorage } from '../companions/test-kit.ts'
import type { Mercenary, MercenaryType } from '../companions/types.ts'
import { catchUp, startCatchUp, stepCatchUp } from '../background/catch-up.ts'
import { loadTestData } from '../data/test-data.ts'
import { advance } from '../engine/advance.ts'
import { openDraft } from '../engine/draft.ts'
import type { Draft } from '../engine/draft.ts'
import { worldOver } from '../engine/fight-world.ts'
import { playerFighter } from '../engine/fighter.ts'
import { addCharacter, debugGame, farmAt, KNIGHT, play } from '../engine/test-kit.ts'
import { startEncounter } from '../fight/encounter.ts'
import { startStatus } from '../fight/status-changes.ts'
import { monsterOf } from '../fight/test-kit.ts'
import type { FightStep } from '../fight/world.ts'
import { createRng } from '../rng.ts'
import type { Combatant, GameState } from '../state/types.ts'
import { hasStatus } from '../statuses/engine.ts'
import { statusHandler } from '../statuses/registry.ts'
import { tuning } from '../tuning.ts'
import './all.ts'
import { COPIES } from './mercenary.ts'
import { MERCENARY_CURES, MERCENARY_SKILL as M } from './mercenary-ids.ts'
import { skillProblem, weaponHit } from './pipeline.ts'
import { hasSkillHandler, skillHandler } from './registry.ts'
import type { SkillContext } from './registry.ts'
import { skippedSkills } from './skip-list.ts'

const data = loadTestData()
const PORING = 1002
const SM_BASH = 5

function merc(type: MercenaryType, grade: number): Mercenary {
  const row = mercenaryRow(data, type, grade)
  if (row === undefined) throw new Error(`no ${type} ${grade}`)
  return { mercId: row.id, hp: row.hp, sp: row.sp, contractEndsAtMs: MERCENARY_CONTRACT_MS, kills: 0 }
}

type Fight = { draft: Draft; step: FightStep; owner: Combatant; merc: Combatant; monster: Combatant; m: Mercenary }

/** c1 (base level 50) and its mercenary against one monster, over a real draft and world. */
function fight(m: Mercenary, mobId = PORING, seed = 7): Fight {
  const state = withCharacter(gameWith(data), 'c1', { baseLevel: 50, mercenary: m })
  const draft = openDraft(state)
  const character = draft.state.characters.c1
  if (character === undefined) throw new Error('no c1')
  const ownerFighter = playerFighter(character, draft.state, data)
  const enc = startEncounter([ownerFighter, ...companionFighters(character, ownerFighter, data)], [monsterOf(data, mobId)], 0, data)
  const step: FightStep = { enc, rng: createRng(seed), data, atMs: 0, partyId: 'p1', events: [], world: worldOver(draft, data) }
  const owner = enc.players.find((p) => p.id === 'c1') as Combatant
  const mercFighter = enc.players.find((p) => p.id === 'c1:merc') as Combatant
  return { draft, step, owner, merc: mercFighter, monster: enc.monsters[0] as Combatant, m }
}

function ctxOf(f: Fight, skillId: number, level: number, target: Combatant | null = f.monster, caster: Combatant = f.merc): SkillContext {
  const skill = data.skill(skillId)
  if (skill === undefined) throw new Error(`no skill ${skillId}`)
  return { step: f.step, enc: f.step.enc, data, rng: f.step.rng, caster, target, skill, level, nowMs: f.step.atMs, emit: (e) => f.step.events?.push(e) }
}

function use(f: Fight, skillId: number, level: number, target: Combatant | null = f.monster, caster: Combatant = f.merc): void {
  const handler = skillHandler(skillId)
  if (handler === undefined) throw new Error(`no handler ${skillId}`)
  handler.use(ctxOf(f, skillId, level, target, caster))
}

const damages = (f: Fight) => f.step.events?.flatMap((e) => (e.kind === 'skillDamage' ? [e.damage] : [])) ?? []

function on(f: Fight, fighter: Combatant, ...names: string[]): void {
  for (const name of names) startStatus(f.step, fighter, name, { level: 1, endsAtMs: 60_000 })
}

describe('the mercenary skills of the data (mercenary_db.yml)', () => {
  it('every skill of every mercenary row has a handler or is on the skip list with a reason', () => {
    const rows = [...Array(6000).keys()].flatMap((n) => data.mercenary(1000 + n) ?? [])
    expect(rows.length).toBe(44)
    for (const row of rows) {
      for (const { skillId } of row.skills) {
        const skill = data.skill(skillId)
        expect(skill, `${row.aegisName} ${skillId}`).toBeDefined()
        const skipped = skippedSkills[skill?.aegisName ?? '']
        expect(hasSkillHandler(skillId) || skipped !== undefined, `${row.aegisName} ${skill?.aegisName}`).toBe(true)
      }
    }
  })

  it('the 30 mercenaries for hire use 37 skills; Sense and Remove Trap are skipped and have no handler', () => {
    const used = new Set<number>()
    for (const type of ['Archer', 'Lancer', 'Swordman'] as const) {
      for (let grade = 1; grade <= 10; grade++) for (const entry of mercenaryRow(data, type, grade)?.skills ?? []) used.add(entry.skillId)
    }
    expect(used.size).toBe(37)
    for (const id of [M.MER_ESTIMATION, M.MA_REMOVETRAP]) {
      expect(hasSkillHandler(id)).toBe(false)
      expect(skippedSkills[data.skill(id)?.aegisName ?? '']?.group).toBe('nothingToActOn')
    }
  })

  it('a mercenary fighter knows its row skills at the row level', () => {
    const swordman = mercenaryCombatant('c1', merc('Swordman', 5), data) as Combatant
    expect(swordman.skills).toEqual({ [M.MS_BASH]: 5, [M.MER_CRASH]: 4, [M.MER_BENEDICTION]: 1 })
  })

  it('each copy runs the stage 5 handler of its player skill', () => {
    for (const [mercId, playerId] of Object.entries(COPIES)) {
      expect(skillHandler(Number(mercId)), `${mercId}`).toBeDefined()
      expect(skillHandler(playerId), `${playerId}`).toBeDefined()
    }
  })
})

describe('copies of player skills (stage 5 handlers, the mercenary as caster)', () => {
  it('MS_BASH level 5 deals the same ratio as Bash level 5 (mercenary_bash.cpp:12-20: 100 + 30 × 5 = 250%)', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const a = fight(merc('Swordman', 5), PORING, seed)
      use(a, M.MS_BASH, 5)
      const b = fight(merc('Swordman', 5), PORING, seed)
      use(b, SM_BASH, 5)
      expect(damages(a)).toEqual(damages(b))
    }
    // Against a plain 250% weapon hit with a hit bonus of 25% of itself, same seed: the same damage.
    const c = fight(merc('Swordman', 5), PORING, 9)
    use(c, M.MS_BASH, 5)
    const d = fight(merc('Swordman', 5), PORING, 9)
    weaponHit(ctxOf(d, M.MS_BASH, 5), d.monster, { ratioPercent: 250, hitPercent: 25 })
    expect(damages(c)[0]).toBeGreaterThan(0)
    expect(damages(c)).toEqual(damages(d))
  })

  it('needs no weapon, arrows or shield (skill_check_condition_mercenary, skill.cpp:3552-3640)', () => {
    const archer = fight(merc('Archer', 1))
    const caster = mercenaryCaster(archer.draft.state.characters.c1 as GameState['characters'][string], archer.merc.skills ?? {})
    expect(skillProblem(caster, archer.merc, { kind: 'skill', skillId: M.MA_DOUBLE, level: 2 }, archer.step.enc, data, 0)).toBeNull()
    const lancer = fight(merc('Lancer', 4))
    const lancerCaster = mercenaryCaster(lancer.draft.state.characters.c1 as GameState['characters'][string], lancer.merc.skills ?? {})
    expect(skillProblem(lancerCaster, lancer.merc, { kind: 'skill', skillId: M.ML_DEFENDER, level: 1 }, lancer.step.enc, data, 0)).toBeNull()
  })

  it('Magnum Break gives Watk_Element (Pre-Renewal, mercenary_magnumbreak.cpp:33-38) and its 20 HP is asked, not taken', () => {
    const f = fight(merc('Swordman', 2))
    use(f, M.MS_MAGNUM, 3)
    expect(hasStatus(f.merc, 'Watk_Element')).toBe(true)
    expect(hasStatus(f.merc, 'Sub_Weaponproperty')).toBe(false)
    // In a turn, through the pipeline: Provoke first (group 5), then Magnum Break; HP stays.
    const g = fight(merc('Swordman', 2))
    g.step.enc.monsters[0]!.statuses = { ...g.step.enc.monsters[0]!.statuses, Provoke: { level: 1, endsAtMs: 60_000 } }
    const hp = g.merc.hp
    expect(mercenaryTurn(g.step, g.merc)).toEqual({ acted: true, skills: true })
    expect(g.step.events).toContainEqual(expect.objectContaining({ kind: 'skillUsed', skillId: M.MS_MAGNUM }))
    expect(g.merc.hp).toBe(hp)
  })

  it('Devotion only on its owner (mercenary_sacrifice.cpp:30-34)', () => {
    const f = fight(merc('Lancer', 3))
    const handler = skillHandler(M.ML_DEVOTION)
    const stranger: Combatant = { ...f.owner, id: 'c9' }
    expect(handler?.usableOn?.(f.merc, f.owner, f.step.enc, 1, undefined, data)).toBe(true)
    expect(handler?.usableOn?.(f.merc, stranger, f.step.enc, 1, undefined, data)).toBe(false)
  })
})

describe('the MER_ skills (reference/src/map/skills/mercenary/)', () => {
  it('Crash 4: 100 + 10 × 4 = 140% (mercenary_crash.cpp:16), the same as a plain 140% hit; Stun 6 × level %', () => {
    let stunned = 0
    const trials = 400
    for (let seed = 1; seed <= trials; seed++) {
      const f = fight(merc('Lancer', 4), PORING, seed)
      // A Poring that lives through the hit (a dead target gets no Stun).
      f.monster.maxHp = 1_000_000
      f.monster.hp = 1_000_000
      use(f, M.MER_CRASH, 5)
      if (hasStatus(f.monster, 'Stun')) stunned++
    }
    // 30% before the Poring's resistance (VIT; status.cpp), which takes a little off.
    expect(stunned / trials).toBeGreaterThan(0.2)
    expect(stunned / trials).toBeLessThan(0.36)
    for (const seed of [3, 4, 5]) {
      const a = fight(merc('Lancer', 4), PORING, seed)
      use(a, M.MER_CRASH, 4)
      const b = fight(merc('Lancer', 4), PORING, seed)
      weaponHit(ctxOf(b, M.MER_CRASH, 4), b.monster, { ratioPercent: 140 })
      expect(damages(a)).toEqual(damages(b))
    }
  })

  it('the six cures end exactly their statuses, on the owner or on itself', () => {
    const cases: [number, string[]][] = Object.entries(MERCENARY_CURES).map(([id, names]) => [Number(id), [...names]])
    expect(cases.map(([id]) => data.skill(id)?.aegisName)).toEqual(['MER_REGAIN', 'MER_TENDER', 'MER_BENEDICTION', 'MER_RECUPERATE', 'MER_MENTALCURE', 'MER_COMPRESS'])
    for (const [id, names] of cases) {
      const f = fight(merc('Swordman', 3))
      on(f, f.owner, ...names, 'Blessing')
      use(f, id, 1, f.owner)
      for (const name of names) expect(hasStatus(f.owner, name), `${id} ${name}`).toBe(false)
      expect(hasStatus(f.owner, 'Blessing')).toBe(true)
    }
    // Regain: Sleep and Stun (mercenary_regain.cpp:12-13); Tender: Freeze and Stone (mercenary_tender.cpp:12-13).
    expect(MERCENARY_CURES[M.MER_REGAIN]).toEqual(['Sleep', 'Stun'])
    expect(MERCENARY_CURES[M.MER_TENDER]).toEqual(['Freeze', 'Stone'])
    expect(MERCENARY_CURES[M.MER_RECUPERATE]).toEqual(['Poison', 'Dpoison', 'Silence'])
  })

  it('in its turn a Swordman 3 cures its owner first (Benediction on Blind)', () => {
    const f = fight(merc('Swordman', 3))
    on(f, f.owner, 'Blind')
    expect(chooseMercenarySkill(f.step, f.merc, mercenaryCaster(f.draft.state.characters.c1!, f.merc.skills ?? {}), f.m)).toEqual({
      action: { kind: 'skill', skillId: M.MER_BENEDICTION, level: 1, target: 'ally' },
      allyId: 'c1'
    })
  })

  it('Scapegoat heals the owner by the mercenary HP and the mercenary dies (mercenary_scapegoat.cpp:14-17)', () => {
    const f = fight(merc('Swordman', 7))
    f.owner.hp = 10
    f.merc.hp = 500
    use(f, M.MER_SCAPEGOAT, 1, f.merc)
    expect(f.owner.hp).toBe(Math.min(10 + 500, f.owner.maxHp))
    expect(f.merc.hp).toBe(0)
    expect(f.step.companionsChanged).toBe(true)
    // It is not used by itself unless the owner says so (tuning.mercenaryUsesScapegoat).
    expect(tuning.mercenaryUsesScapegoat).toBe(false)
  })

  it('Weapon Quicken: attack delay and motion × 700 / 1000 (val2 300, status.cpp:11056-11058, 8425-8427)', () => {
    const f = fight(merc('Swordman', 8))
    const delay = f.merc.attackDelayMs
    const motion = f.merc.attackMotionMs
    use(f, M.MER_QUICKEN, 10, f.merc)
    expect(hasStatus(f.merc, 'Merc_Quicken')).toBe(true)
    expect(f.merc.attackDelayMs).toBe(Math.trunc((delay * 700) / 1000))
    expect(f.merc.attackMotionMs).toBe(Math.trunc((motion * 700) / 1000))
  })

  it('Spiral Pierce by a mercenary: a weapon hit, no Ankle Snare (mercenary_spiralpierce.cpp)', () => {
    const f = fight(merc('Lancer', 10))
    use(f, M.ML_SPIRALPIERCE, 5)
    expect(hasStatus(f.monster, 'Ankle')).toBe(false)
    expect(f.step.events).toContainEqual(expect.objectContaining({ kind: 'skillDamage', skillId: M.ML_SPIRALPIERCE }))
  })

  it('Lex Aeterna doubles a mercenary normal attack, not its skill, and ends either way (battle.cpp:1743-1750)', () => {
    const aeterna = statusHandler('Aeterna')
    const f = fight(merc('Swordman', 5))
    const hit = (skillId: number | null) => ({ sourceId: 'c1:merc', amount: 100, kind: 'weapon' as const, ranged: false, skillId, blocked: false })
    on(f, f.monster, 'Aeterna')
    const status = f.monster.statuses.Aeterna!
    expect(aeterna?.onDamageTaken?.({ step: f.step, self: f.monster, name: 'Aeterna', status }, hit(M.MS_BASH)).amount).toBe(100)
    expect(hasStatus(f.monster, 'Aeterna')).toBe(false)
    on(f, f.monster, 'Aeterna')
    expect(aeterna?.onDamageTaken?.({ step: f.step, self: f.monster, name: 'Aeterna', status }, hit(null)).amount).toBe(200)
    // Anyone else's skill is doubled.
    on(f, f.monster, 'Aeterna')
    expect(aeterna?.onDamageTaken?.({ step: f.step, self: f.monster, name: 'Aeterna', status }, { ...hit(SM_BASH), sourceId: 'c1' }).amount).toBe(200)
  })
})

describe('the mercenary turn (builder order, companions/mercenary-turn.ts)', () => {
  it('a Swordman 1 Decreases AGI on a target without it first, then Bashes; its skill delay holds skills only', () => {
    expect(mercenaryTurnSkills(data, merc('Swordman', 1)).map((s) => s.skillId)).toEqual([M.MER_DECAGI, M.MS_BASH])
    const f = fight(merc('Swordman', 1))
    expect(mercenaryTurn(f.step, f.merc)).toEqual({ acted: true, skills: true })
    // Decrease AGI has a 1 s cast: the cast begins, then lands on the next turn.
    expect(f.merc.casting?.skillId).toBe(M.MER_DECAGI)
    f.step.atMs = f.step.enc.next['c1:merc'] ?? 0
    f.step.enc.nowMs = f.step.atMs
    expect(mercenaryTurn(f.step, f.merc)).toEqual({ acted: true, skills: true })
    expect(f.step.events).toContainEqual(expect.objectContaining({ kind: 'skillUsed', skillId: M.MER_DECAGI }))
    // Its 1 s after-cast delay blocks its skills, not its normal attacks.
    expect(f.merc.skillReadyAtMs).toBe(f.step.atMs + 1_000)
  })

  it('the same seed gives the same turns', () => {
    const run = (seed: number) => {
      const f = fight(merc('Lancer', 8), PORING, seed)
      for (let n = 0; n < 6; n++) {
        mercenaryTurn(f.step, f.merc)
        f.step.atMs = Math.max(f.step.atMs + 1, f.step.enc.next['c1:merc'] ?? 0)
        f.step.enc.nowMs = f.step.atMs
      }
      return f.step.events
    }
    expect(run(11)).toEqual(run(11))
  })
})

describe('mercenary skills in the game loop', () => {
  /** A Knight farming prt_fild08 with a grade 5 Swordman (Bash, Crash, Benediction) on autoRenew. */
  function knightWithSwordman(seed = 3): GameState {
    let state = addCharacter(debugGame(seed), data, KNIGHT).state
    state = withStorage(state, {}, 1_000_000)
    state = play(state, data, { kind: 'hireMercenary', characterId: 'c1', type: 'Swordman', grade: 5, autoRenew: true })
    return farmAt(state, data, 'prt_fild08')
  }

  it('the mercenary uses its skills in real fights, the same each run', () => {
    const state = knightWithSwordman()
    const first = advance(state, data, 10 * 60_000)
    const used = first.events.filter((e) => e.kind === 'skillUsed' && e.sourceId === 'c1:merc')
    expect(used.length).toBeGreaterThan(0)
    expect(advance(state, data, 10 * 60_000)).toEqual(first)
  })

  it('catch-up in one go equals catch-up step by step, and advance in one step equals minute steps', () => {
    const state = knightWithSwordman(4)
    const HOUR = 3_600_000
    const once = catchUp(state, data, 2 * HOUR)
    for (const stepMs of [HOUR / 2, 17 * 60_000 + 3]) {
      let run = startCatchUp(state, 2 * HOUR)
      while (run.doneMs < run.totalMs) run = stepCatchUp(run, data, stepMs)
      expect(run.state).toEqual(once.state)
      expect(run.summary).toEqual(once.summary)
    }
    let stepped = state
    for (let n = 0; n < 30; n++) stepped = advance(stepped, data, 60_000, [], { collectEvents: false }).state
    expect(stepped).toEqual(advance(state, data, 30 * 60_000, [], { collectEvents: false }).state)
  })
})

describe('a cast mercenary trap blocks the next trap (owner decision 2026-11-25, L-4)', () => {
  it('Sandman cast through its handler leaves a zone the mercenary owns, and it does not lay another', () => {
    const f = fight(merc('Archer', 8))
    on(f, f.merc, data.skill(M.MER_QUICKEN)?.status ?? '')
    on(f, f.monster, data.skill(M.MER_PROVOKE)?.status ?? '')
    const caster = mercenaryCaster(f.draft.state.characters.c1!, mercenarySkills(data.mercenary(f.m.mercId)!))
    expect(chooseMercenarySkill(f.step, f.merc, caster, f.m)?.action.skillId).toBe(M.MA_SANDMAN)
    use(f, M.MA_SANDMAN, 3)
    const zone = f.step.enc.zones?.[0]
    expect(zone).toMatchObject({ ownerId: 'c1:merc' })
    expect(data.skill(zone!.skillId)?.flags).toContain('IsTrap')
    expect(chooseMercenarySkill(f.step, f.merc, caster, f.m)).toBeNull()
  })
})
