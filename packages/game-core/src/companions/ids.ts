import type { CharacterId, Combatant } from '../state/types.ts'

/**
 * Fighter ids of the companions that fight (stage 6 Task 4): `${ownerId}:hom` and `${ownerId}:merc`. Kept in a
 * module of their own, with no imports of rules, so that the exp share and the MVP rule can read them.
 */

export const HOM_SUFFIX = ':hom'
export const MERC_SUFFIX = ':merc'

export function homunculusFighterId(ownerId: CharacterId): string {
  return `${ownerId}${HOM_SUFFIX}`
}

export function mercenaryFighterId(ownerId: CharacterId): string {
  return `${ownerId}${MERC_SUFFIX}`
}

/** True for a homunculus or mercenary fighter. */
export function isCompanionFighter(fighter: Combatant): boolean {
  return fighter.kind === 'homunculus' || fighter.kind === 'mercenary'
}

/** The owner of a companion fighter id or damage-record key (`c1:hom` → `c1`); the id itself for anything else. */
export function ownerKey(id: string): CharacterId {
  if (id.endsWith(HOM_SUFFIX)) return id.slice(0, -HOM_SUFFIX.length)
  if (id.endsWith(MERC_SUFFIX)) return id.slice(0, -MERC_SUFFIX.length)
  return id
}

/** True for a homunculus damage-record key (`c1:hom`). */
export function isHomunculusKey(id: string): boolean {
  return id.endsWith(HOM_SUFFIX)
}

/**
 * The key a fighter's damage is logged under in `Encounter.damageBy` / `tankedBy`, as the reference's damage log
 * (`mob_log_damage`, mob.cpp:2684-2706): a mercenary's damage goes on its master's own entry (no flag), a
 * homunculus's on an entry of its own flagged `MDLF_HOMUN` for the same master (`c1:hom` here), everyone else's on
 * its own id.
 */
export function damageLogKey(fighter: Combatant): string {
  return fighter.kind === 'mercenary' ? ownerKey(fighter.id) : fighter.id
}
