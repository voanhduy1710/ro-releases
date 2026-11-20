import type { Derived } from '../derive/derived.ts'
import type { Character, Combatant } from '../state/types.ts'

/**
 * Turns a character and its worked-out stats into a fighter. Everything the damage rules need is copied in, so a
 * fight never has to look at the character or its gear again.
 *
 * - `atkMin` / `atkMax` are 0 and the right-hand weapon attack: the real lower end of a player's roll depends on
 *   DEX and the weapon level and is worked out per hit (battle.cpp:2545-2562).
 * - Players are rank `Normal`.
 * - `bonuses` is the same object `derived` holds; nothing in a fight changes it.
 */
export function toCombatant(character: Character, derived: Derived): Combatant {
  return {
    kind: 'player',
    id: character.id,
    mobId: null,
    level: character.baseLevel,
    hp: character.hp,
    sp: character.sp,
    maxHp: derived.maxHp,
    maxSp: derived.maxSp,
    stats: { ...derived.stats },
    hit: derived.hit,
    flee: derived.flee,
    critical: derived.critical,
    perfectDodge: derived.perfectDodge,
    def: derived.def,
    def2: derived.def2,
    mdef: derived.mdef,
    mdef2: derived.mdef2,
    atkMin: 0,
    atkMax: derived.weaponAtk,
    baseAtk: derived.baseAtk,
    matkMin: derived.matkMin,
    matkMax: derived.matkMax,
    weapon: {
      atk: derived.weaponAtk,
      level: derived.weaponLevel,
      type: derived.weaponType,
      element: derived.weaponElement,
      refine: derived.weaponRefine
    },
    leftWeapon: derived.leftWeapon === null ? null : { ...derived.leftWeapon },
    arrowAtk: derived.arrowAtk,
    element: derived.defenseElement,
    elementLevel: derived.defenseElementLevel,
    race: derived.race,
    size: derived.size,
    monsterClass: 'Normal',
    attackDelayMs: derived.attackDelayMs,
    attackMotionMs: derived.attackMotionMs,
    attackRangeCells: derived.attackRangeCells,
    bonuses: derived.bonuses,
    statuses: {},
    attackersCount: 0
  }
}
