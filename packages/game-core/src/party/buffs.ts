import type { GameData } from '../data/game-data.ts'
import { putCharacter, takeZeny } from '../engine/draft.ts'
import type { Draft } from '../engine/draft.ts'
import { playerFighter } from '../engine/fighter.ts'
import { grantedSkillLevel } from '../equipment/bonus-set.ts'
import type { GameEvent } from '../fight/events.ts'
import { allyPicked } from '../fight/row-pick.ts'
import { aimedAction, allyFor, allyFound, ruleHolds } from '../rules/skill-rules.ts'
import { SKILL } from '../skills/ids.ts'
import { afterCastDelayMs, aimOf, castMsOf, MIN_SKILL_DELAY_MS, skillCost } from '../skills/pipeline.ts'
import { skillHandler } from '../skills/registry.ts'
import type { CharacterId, Combatant, Encounter, Party, SkillRule } from '../state/types.ts'
import { statusEntry } from '../statuses/registry.ts'
import { tuning } from '../tuning.ts'

/**
 * Buffs recast between fights (stage 4 Task 2): the support buffs a rule list names - Blessing, Increase AGI and
 * Angelus - are cast at the moment the next fight is found, on whoever the rule aims them at, so a member whose
 * buff ran out while the party searched starts the fight with it again. Every other skill waits for the fight.
 */
const BETWEEN_FIGHT_BUFFS: ReadonlySet<number> = new Set([SKILL.AL_BLESSING, SKILL.AL_INCAGI, SKILL.AL_ANGELUS])

/** Angelus goes on every living member (angelus.cpp:29-31); the others on the one they are aimed at. */
const PARTY_WIDE: ReadonlySet<number> = new Set([SKILL.AL_ANGELUS])

/**
 * Each living member, in the party's order, goes through its rule list once: every rule that names one of the
 * between-fight buffs, whose condition holds and that the member can pay for (SP, and HP for Increase AGI), is
 * cast - again for further allies while its condition still finds one that was not buffed yet.
 *
 * Builder's rules (stage 4 Task 2 review), the reference having no "between fights":
 * - A buff is recast only on a target that lacks its status or has less than `tuning.buffRecastBelowMs` (30 s) of
 *   it left at `atMs`; a buff still running longer is left alone and costs nothing.
 * - Each cast takes the caster's time as in a fight: its cast time with the caster's DEX and gear (`castMsOf`), at
 *   whose end the SP is paid and the status starts, then its after-cast delay (`afterCastDelayMs`). A caster's casts
 *   follow one another; casters cast side by side. There is no cast to break: the party is not fighting.
 *
 * The cost and the statuses go straight onto the characters in the draft; `skillUsed` and `statusStart` events are
 * reported to `events`, each at the end of its cast (a caster's events together, casters in the party's order).
 * Returns the game time at which the slowest caster has finished, when the fight starts (`atMs` when nothing was
 * cast).
 */
export function recastBuffs(draft: Draft, data: GameData, party: Party, atMs: number, events: GameEvent[] | null): number {
  let doneAtMs = atMs
  for (const casterId of party.members) {
    const rules = draft.state.characters[casterId]?.skillRules ?? []
    const clock = { atMs }
    for (const rule of rules) {
      const buffed = new Set<CharacterId>()
      for (let tries = 0; tries < party.members.length; tries++) {
        const cast = castOnce(draft, data, party, casterId, rule, atMs, clock, events, buffed)
        if (!cast) break
      }
    }
    doneAtMs = Math.max(doneAtMs, clock.atMs)
  }
  return doneAtMs
}

function castOnce(
  draft: Draft,
  data: GameData,
  party: Party,
  casterId: CharacterId,
  rule: SkillRule,
  atMs: number,
  clock: { atMs: number },
  events: GameEvent[] | null,
  buffed: Set<CharacterId>
): boolean {
  if (rule.enabled === false) return false
  const action = aimedAction(rule, data)
  if (action.kind !== 'skill' || !BETWEEN_FIGHT_BUFFS.has(action.skillId) || skillHandler(action.skillId) === undefined) return false
  const skill = data.skill(action.skillId)
  if (skill === undefined || skill.status === null) return false

  const fighters = livingFighters(draft, data, party)
  const caster = fighters.find((fighter) => fighter.id === casterId)
  const character = draft.state.characters[casterId]
  if (caster === undefined || character === undefined || caster.overweight === true) return false
  const known = Math.max(character.skills[skill.id] ?? 0, grantedSkillLevel(caster.bonuses, skill.id))
  if (!Number.isInteger(action.level) || action.level < 1 || action.level > known) return false

  // The fight that is about to start: only the members, so conditions about monsters do not hold.
  const scene: Encounter = { startedAtMs: atMs, nowMs: atMs, players: fighters, monsters: [], next: {}, damageBy: {}, tankedBy: {} }
  if (!ruleHolds(rule.when, caster, scene, data)) return false
  const aim = aimOf(skill, action)
  if (aim === 'enemy') return false
  // null: the rule's ally conditions hold, but no single ally meets them all; cast nothing (review N1).
  // A Tank / row pick limits the allies as in a fight (fight/row-pick.ts); between fights the tank is the front row's first.
  const picked = (ally: Combatant): boolean => aim !== 'ally' || allyPicked(action.pick, ally, scene)
  const found = allyFound(rule.when, scene, picked, caster, data)
  if (found === null) return false
  const targetId = aim === 'self' ? casterId : allyFor(action, found, scene, data, picked)
  const target = fighters.find((fighter) => fighter.id === targetId)
  if (target === undefined || buffed.has(target.id)) return false
  if (handlerRefuses(action.skillId, caster, target)) return false
  const held = statusEntry(target.statuses, skill.status)?.[1]
  if (held !== undefined && held.endsAtMs - atMs >= tuning.buffRecastBelowMs) return false

  const cost = skillCost(skill, action.level)
  if (caster.sp < cost.sp || (cost.hp > 0 && caster.hp <= cost.hp) || draft.state.account.zeny < cost.zeny) return false
  const paid = { ...character, sp: character.sp - cost.sp, hp: character.hp - cost.hp }
  putCharacter(draft, paid)
  if (cost.zeny > 0) takeZeny(draft, cost.zeny)
  // The skill lands at the end of its cast; the caster is free again after the after-cast delay.
  // unit_set_castdelay (unit.cpp:1981-1983) also holds the caster at least `min_skill_delay_limit` from cast start.
  const startsAtMs = clock.atMs
  const landsAtMs = startsAtMs + castMsOf(caster, skill, action.level)
  clock.atMs = Math.max(landsAtMs + afterCastDelayMs(caster, skill, action.level), startsAtMs + MIN_SKILL_DELAY_MS)
  events?.push({ kind: 'skillUsed', atMs: landsAtMs, partyId: party.id, sourceId: casterId, targetId: target.id, skillId: skill.id, level: action.level, hp: paid.hp, sp: paid.sp })

  // The shape `applyStatus` (statuses/engine.ts) gives these buffs: none has a start hook, a tick or values.
  const status = { endsAtMs: landsAtMs + (skill.duration1[action.level - 1] ?? 0), level: action.level, sourceId: casterId, vals: [], nextTickAtMs: null }
  const recipients = PARTY_WIDE.has(skill.id) ? fighters.map((fighter) => fighter.id) : [target.id]
  for (const id of recipients) {
    const member = draft.state.characters[id]
    if (member === undefined) continue
    putCharacter(draft, { ...member, statuses: { ...member.statuses, [skill.status]: status } })
    events?.push({ kind: 'statusStart', atMs: landsAtMs, partyId: party.id, id, status: skill.status, level: status.level, endsAtMs: status.endsAtMs })
    buffed.add(id)
  }
  return true
}

/** The handler's own "not on this one" (Heal on a living enemy); none of the buffs has one today. */
function handlerRefuses(skillId: number, caster: Combatant, target: Combatant): boolean {
  const handler = skillHandler(skillId)
  return handler?.usableOn !== undefined && !handler.usableOn(caster, target)
}

/** The party's living members as fighters, as they are in the draft now. */
function livingFighters(draft: Draft, data: GameData, party: Party): Combatant[] {
  const fighters: Combatant[] = []
  for (const id of party.members) {
    const character = draft.state.characters[id]
    if (character !== undefined && character.hp > 0) fighters.push(playerFighter(character, draft.state, data))
  }
  return fighters
}
