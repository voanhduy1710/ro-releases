import type { Character, Combatant } from '../state/types.ts'
import type { FightStep } from '../fight/world.ts'
import { startStatus } from '../fight/status-changes.ts'
import { bonusValue, modifierExactly } from '../equipment/bonus-set.ts'
import { applyStatus } from './engine.ts'
import { registerStatus, statusEntry } from './registry.ts'
import { tuning } from '../tuning.ts'

/**
 * Breaking gear (`skill_break_equip`, reference/src/map/skill.cpp:1944-2050), shared by Over Thrust, Meltdown,
 * Acid Terror, Demonstration and Acid Demonstration. A monster's gear is never broken by players
 * (`break_mob_equip: no`, battle.conf:201) unless the attacker is under Meltdown; then the matching strip status
 * goes on the monster. A player's broken piece is a `Broken*` status on the character: `equipment/worn.ts` leaves
 * that piece out until the party's next rest repairs it (plan default `gearRepairsAtRest`).
 */
export type GearPart = 'weapon' | 'armor' | 'shield' | 'helm'

/** The reference's order of `where_list` (skill.cpp:1953). */
const ORDER: readonly GearPart[] = ['weapon', 'armor', 'shield', 'helm']
const PROTECTION: Record<GearPart, string> = { weapon: 'Cp_Weapon', armor: 'Cp_Armor', shield: 'Cp_Shield', helm: 'Cp_Helm' }
const STRIP: Record<GearPart, string> = { weapon: 'Stripweapon', armor: 'Striparmor', shield: 'Stripshield', helm: 'Striphelm' }
const STRIP_SKILL: Record<GearPart, string> = { weapon: 'RG_STRIPWEAPON', armor: 'RG_STRIPARMOR', shield: 'RG_STRIPSHIELD', helm: 'RG_STRIPHELM' }
export const BROKEN: Record<GearPart, string> = { weapon: 'BrokenWeapon', armor: 'BrokenArmor', shield: 'BrokenShield', helm: 'BrokenHelm' }
/** `break_mob_equip` (battle.conf:201). */
const BREAK_MOB_EQUIP = false
/** Fists, axes, maces, staves, books and Huuma shuriken never break (skill.cpp:1968-1983). */
const UNBREAKABLE_WEAPONS = new Set(['Fist', '1hAxe', '2hAxe', 'Mace', '2hMace', 'Staff', '2hStaff', 'Book', 'Huuma'])

/** Whether the fighter has something in that slot (`pc_checkequip`): a held weapon, a shield, body armour, a top headgear. */
export function wears(step: FightStep, fighter: Combatant, part: GearPart): boolean {
  // A broken piece is unequipped in the reference, so pc_checkequip no longer finds it.
  if (statusEntry(fighter.statuses, BROKEN[part]) !== undefined) return false
  if (part === 'weapon') return fighter.weapon.type !== 'Fist' || fighter.leftWeapon !== null
  if (part === 'shield') return (step.world?.shield?.(fighter.id) ?? null) !== null
  const equipment = step.world?.character(fighter.id)?.equipment
  return part === 'armor' ? equipment?.armor !== undefined : equipment?.headTop !== undefined
}

/**
 * Rolls each part in reference order with `ratePer10000` and breaks what fails. Chemical Protection of a part skips
 * its roll. Returns the parts broken (or stripped, for a monster).
 */
export function breakEquip(step: FightStep, source: Combatant, target: Combatant, parts: readonly GearPart[], ratePer10000: number): GearPart[] {
  if (target.hp <= 0) return []
  const player = target.kind === 'player'
  if (!BREAK_MOB_EQUIP && !player && statusEntry(source.statuses, 'Meltdown') === undefined) return []
  let rate = ratePer10000
  let where = parts.filter((part) => !player || modifierExactly(target.bonuses, 'unbreakable', part) === 0)
  if (player) {
    rate -= Math.trunc((rate * bonusValue(target.bonuses, 'breakResistancePercent')) / 100)
    // skill.cpp:1968-1983 also lists W_DOUBLE_AA/DA/SA: an axe in either hand protects the weapon.
    if (UNBREAKABLE_WEAPONS.has(target.weapon.type) || target.leftWeapon?.type === '1hAxe') where = where.filter((part) => part !== 'weapon')
  }
  // equip_skill_break_rate and equip_self_break_rate are 100 (battle.conf:144-148): no scaling.
  const broken: GearPart[] = []
  for (const part of ORDER) {
    if (!where.includes(part)) continue
    if (statusEntry(target.statuses, PROTECTION[part]) !== undefined) continue
    if (step.rng.int(0, 9999) >= rate) continue
    if (!player) {
      const skill = step.data.skillByName(STRIP_SKILL[part])
      if (applyStatus(step, target, STRIP[part], { source, level: 0, durationMs: skill?.duration1[0] ?? 0, ratePer10000: 10000 })) broken.push(part)
      continue
    }
    if (!wears(step, target, part) || statusEntry(target.statuses, BROKEN[part]) !== undefined) continue
    startStatus(step, target, BROKEN[part], { level: 1, endsAtMs: Number.MAX_SAFE_INTEGER, sourceId: source.id })
    broken.push(part)
  }
  return broken
}

/** The character with its broken gear repaired, for the party's rest (plan default `gearRepairsAtRest`). */
export function repairGear(character: Character): Character {
  if (!tuning.gearRepairsAtRest) return character
  const names = Object.values(BROKEN)
  if (!names.some((name) => character.statuses[name] !== undefined)) return character
  const statuses = { ...character.statuses }
  for (const name of names) delete statuses[name]
  return { ...character, statuses }
}

// Broken pieces: the effect (the piece is not worn) is in equipment/worn.ts.
for (const name of Object.values(BROKEN)) registerStatus(name, {})
// Chemical Protection: its effect is the skipped roll in breakEquip above (skill.cpp:1987-1989).
for (const name of Object.values(PROTECTION)) registerStatus(name, {})

// ref: status.cpp:10968-10979; battle.cpp:4366-4367. A stripped monster weapon lowers its attack by 25%.
registerStatus('Stripweapon', {
  start({ self }) { return [self.kind === 'player' ? 0 : 25] },
  attackPercent(status) { return -(status.vals?.[0] ?? 0) }
})
// ref: status.cpp:10976-10979,6933-6934. A stripped monster armour lowers VIT by 40%; a monster's VIT defence
// is its VIT and its magic defence INT + VIT / 2 (combat/monster.ts).
registerStatus('Striparmor', {
  start({ self }) { return [self.kind === 'player' ? 0 : 40] },
  fighter(status, self) {
    const percent = status.vals?.[0] ?? 0
    if (percent === 0) return
    const vit = self.stats.vit - Math.trunc((self.stats.vit * percent) / 100)
    self.def2 = Math.max(0, self.def2 - (self.stats.vit - vit))
    self.mdef2 = Math.max(0, self.mdef2 - (Math.trunc(self.stats.vit / 2) - Math.trunc(vit / 2)))
    self.stats = { ...self.stats, vit }
  }
})
