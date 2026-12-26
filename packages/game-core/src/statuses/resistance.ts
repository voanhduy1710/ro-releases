import { bonusValue, modifierFor } from '../equipment/bonus-set.ts'
import type { Combatant } from '../state/types.ts'
import {statusEntry} from './registry.ts'

/** `gtb_sc_immunity` (conf/battle/items.conf:76): the magic immunity at which a player counts as status-immune. */
export const GTB_STATUS_IMMUNITY = 50

/**
 * `status_isimmune` (status.cpp:9285-9300): under Hermode, or a player whose magic immunity (Golden Thief Bug card,
 * `bNoMagicDamage`) is at least `gtb_sc_immunity`. Monster status immunity (MD_STATUSIMMUNE) is not this.
 */
export function statusImmune(target: Combatant): boolean {
  if (statusEntry(target.statuses, 'Hermode') !== undefined) return true
  return target.kind === 'player' && bonusValue(target.bonuses, 'magicImmunityPercent') >= GTB_STATUS_IMMUNITY
}

export type ResistanceOptions = {
  noRateDef?: boolean
  noTickDef?: boolean
  minRate?: number
  minDurationMs?: number
}

/**
 * The name under which gear resists a status. Gear says Stone and means the turning to stone that comes first:
 * `Eff_Stone` is SC_STONEWAIT (reference/src/map/script_constants.hpp:950). Every other status has one name.
 */
const resistedAs = (name: string): string => (name === 'StoneWait' ? 'Stone' : name)

/**
 * Pre-renewal status_get_sc_def (reference/src/map/status.cpp:9620-9972).
 * Return the adjusted chance/duration without consuming RNG. Database immunity/fail lists are lifecycle rules.
 * Integer divisions truncate at the same steps as C++; item resistance changes chance only in pre-renewal.
 */
export function statusResist(
  source: Combatant, target: Combatant, name: string, ratePer10000: number, durationMs: number,
  options: ResistanceOptions = {}
): { ratePer10000: number; durationMs: number } {
  const { vit, luk, int, str, agi } = target.stats
  let percentDef = 0
  let fixedDef = 0
  let tickDef: number | null = null
  let fixedTickDef = 0
  const levelDef = target.level * 10 - source.level * 10
  let reduced = true
  switch (name.toLowerCase()) {
    case 'poison': case 'dpoison':
      percentDef = vit * 100
      fixedDef = luk * 10 + levelDef
      if (target.kind === 'player') { tickDef = vit * 75; fixedTickDef = luk * 100 }
      else { durationMs = Math.trunc(durationMs / 2); tickDef = Math.trunc(vit * 200 / 3) }
      break
    case 'stun': case 'silence': case 'bleeding':
      percentDef = vit * 100
      fixedDef = luk * 10 + levelDef
      fixedTickDef = luk * 10
      break
    case 'sleep':
      percentDef = int * 100
      fixedDef = luk * 10 + levelDef
      fixedTickDef = luk * 10
      break
    case 'stonewait':
      percentDef = target.mdef * 100
      fixedDef = luk * 10 + levelDef
      tickDef = 0
      break
    case 'freeze':
      percentDef = target.mdef * 100
      fixedDef = luk * 10 + levelDef
      fixedTickDef = -source.stats.luk * 10
      break
    case 'curse':
      if (luk === 0) return { ratePer10000: 0, durationMs: 0 }
      percentDef = luk * 100
      fixedDef = luk * 10 - source.level * 10
      tickDef = vit * 100
      fixedTickDef = luk * 10
      break
    case 'blind':
      percentDef = (vit + int) * 50
      fixedDef = luk * 10 + levelDef
      fixedTickDef = luk * 10
      break
    case 'confusion':
      percentDef = (str + int) * 50
      fixedDef = -levelDef - luk * 10
      fixedTickDef = luk * 10
      break
    case 'decreaseagi':
      if (target.kind === 'player') durationMs = Math.trunc(durationMs / 2)
      fixedDef = target.mdef * 100
      break
    case 'jointbeat':
      fixedTickDef = 1000 * Math.trunc((Math.trunc(luk / 2) + Math.trunc(agi / 5)) / 2)
      break
    default: reduced = false
  }
  // battle.cpp:8604-8607: both default defense rates and maximum natural resistance are 100%.
  percentDef = Math.min(percentDef, 10000)
  fixedDef = Math.min(fixedDef, 10000)
  // ref: status.cpp:9900-9907; Gospel immunity, else pre-re Siegfried val3, is added after the cap on natural
  // resistance. Pre-re Siegfried val3 is the unit's val2 = 10 * skill level (skill.cpp:5976-5979,6556; the
  // status.cpp:11093 override is renewal only).
  const gospel=statusEntry(target.statuses,'Scresist')?.[1],siegfried=statusEntry(target.statuses,'Siegfried')?.[1]
  percentDef+=(gospel!==undefined?gospel.level:siegfried===undefined?0:siegfried.vals?.[1] ?? 10*siegfried.level)*100
  tickDef ??= percentDef
  if (reduced && !options.noRateDef) {
    ratePer10000 -= Math.trunc(ratePer10000 * percentDef / 10000)
    ratePer10000 -= fixedDef
    if (target.kind === 'player') {
      ratePer10000 -= Math.trunc(ratePer10000 * modifierFor(target.bonuses,'statusResistance',resistedAs(name)) / 10000)
    }
    if (ratePer10000 > 0 && ratePer10000 % 10 !== 0) ratePer10000 += 10 - ratePer10000 % 10
  }
  if (reduced && !options.noTickDef) {
    durationMs -= Math.trunc(durationMs * tickDef / 10000)
    durationMs -= fixedTickDef
  }
  return {
    ratePer10000: Math.max(ratePer10000, options.minRate ?? 0),
    durationMs: Math.max(durationMs, options.minDurationMs ?? 1)
  }
}
