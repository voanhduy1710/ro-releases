import type { SheetJson, WeaponType } from '@ro-idle/game-data'

export type AttackGroup = 'attack1' | 'attack2' | 'attack3'

/**
 * The swing sound the client plays for each kind of weapon. Body sheets mark one frame of `attack2` and `attack3`
 * with such a sound, and which weapon sits on which of the two differs by job: a Swordman swings a sword in
 * `attack2` and a spear in `attack3`, an Archer shoots in `attack2`, a Thief in `attack3`.
 */
const SWING_SOUNDS: Partial<Record<WeaponType, string[]>> = {
  Dagger: ['attack_short_sword.wav'],
  '1hSword': ['attack_sword.wav', 'attack_twohand_sword.wav', 'attack_short_sword.wav'],
  '2hSword': ['attack_twohand_sword.wav', 'attack_sword.wav'],
  '1hSpear': ['attack_spear.wav'],
  '2hSpear': ['attack_spear.wav'],
  '1hAxe': ['attack_axe.wav'],
  '2hAxe': ['attack_axe.wav'],
  Mace: ['attack_mace.wav'],
  '2hMace': ['attack_mace.wav'],
  Staff: ['attack_rod.wav'],
  '2hStaff': ['attack_rod.wav'],
  Bow: ['attack_bow.wav'],
  Book: ['attack_book.wav', 'attack_mace.wav']
}

/** Used when the body sheet names no sound for the weapon (most 2nd-job sheets name none at all). Builder's call. */
const FALLBACK_GROUP: AttackGroup = 'attack2'

/**
 * Which attack animation a body plays with a weapon: bare hands are always `attack1`; otherwise the group whose
 * swing sound fits the weapon, read from the body's own sheet.
 */
export function actionForWeapon(body: SheetJson, weaponType: WeaponType): AttackGroup {
  if (weaponType === 'Fist') return 'attack1'
  for (const sound of SWING_SOUNDS[weaponType] ?? []) {
    const index = body.sounds.indexOf(sound)
    if (index < 0) continue
    for (const group of ['attack2', 'attack3'] as const) {
      const plays = body.actions.some((action) => action.group === group && action.frames.some((frame) => frame.sound === index))
      if (plays) return group
    }
  }
  return FALLBACK_GROUP
}
