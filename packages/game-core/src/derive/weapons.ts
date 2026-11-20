import type { Element, WeaponType } from '@ro-idle/game-data'
import { bonusElement, bonusValue } from '../equipment/bonus-set.ts'
import type { BonusSet } from '../equipment/bonus-set.ts'
import type { WornPiece } from '../equipment/worn.ts'

/** The reference keeps weapon attack in an unsigned 16-bit field (pc.cpp:3752-3760). */
const USHORT_MAX = 65535

/** What one hand attacks with. Bare hands are type `Fist`, level 0. */
export type HeldWeapon = {
  /** The weapon's own attack plus flat `atk` bonuses for that hand. Refine attack is not in it (see `RefineBonus`). */
  atk: number
  /** 1 to 4; 0 for bare hands. */
  level: number
  type: WeaponType
  /** Attacking element. */
  element: Element
  refine: number
}

export type Hands = {
  right: HeldWeapon
  /** A weapon held in the left hand alone; null otherwise (also for a shield or a two-handed weapon). */
  left: HeldWeapon | null
  /** The one weapon type the reference works with for base attack and attack speed (`sd->status.weapon`). */
  statusType: WeaponType
  /** True when the two weapons count as dual wield for attack speed. */
  dual: boolean
  /** Attack of the worn ammunition; it is rolled separately from weapon attack and only by weapons that shoot. */
  arrowAtk: number
  rangeCells: number
}

/** Base attack counts DEX first for these (status.cpp:2437-2447). */
const DEX_WEAPONS: readonly WeaponType[] = ['Bow', 'Musical', 'Whip', 'Revolver', 'Rifle', 'Gatling', 'Shotgun', 'Grenade']
/** These shoot the worn ammunition (battle.cpp:7163). */
const AMMO_WEAPONS: readonly WeaponType[] = ['Bow', 'Revolver', 'Rifle', 'Gatling', 'Shotgun', 'Grenade']
/** Only pairs of these are dual wield; any other pair counts as the right-hand weapon alone (pc.cpp:1516-1555). */
const DUAL_WEAPONS: readonly WeaponType[] = ['Dagger', '1hSword', '1hAxe']

export function usesDexForBaseAttack(type: WeaponType): boolean {
  return DEX_WEAPONS.includes(type)
}

export function shootsAmmo(type: WeaponType): boolean {
  return AMMO_WEAPONS.includes(type)
}

/**
 * Reads the hands as `status_calc_pc_sub` does (status.cpp:3940-3989, 4042-4045, 4216-4219).
 * - A weapon held in the left hand alone is the left weapon; every other weapon is the right weapon. With no
 *   weapon the right hand is a fist: attack 0, level 0, and flat `atk` bonuses of the gear still count.
 * - Nothing here refuses an illegal set (two-handed weapon and shield): the weapon attacks, the shield defends.
 * - With a weapon that shoots, the ammunition's element becomes the weapon's (pc.cpp:3883-3893).
 */
export function readHands(worn: readonly WornPiece[], bonuses: BonusSet): Hands {
  const rightPiece = worn.find((w) => w.item.type === 'Weapon' && w.source === 'main')
  const leftPiece = worn.find((w) => w.item.type === 'Weapon' && w.source === 'leftWeapon')

  const right = held(rightPiece, bonusValue(bonuses, 'atk'), bonusElement(bonuses, 'attackElement'))
  const left =
    leftPiece === undefined
      ? null
      : held(leftPiece, bonusValue(bonuses, 'atk', 'leftWeapon'), bonusElement(bonuses, 'attackElement', 'leftWeapon'))

  // pc_calcweapontype (pc.cpp:1516-1555): one weapon gives its type whichever hand holds it.
  const statusType = left !== null && right.type === 'Fist' ? left.type : right.type
  const dual = left !== null && DUAL_WEAPONS.includes(right.type) && DUAL_WEAPONS.includes(left.type)

  const shoots = shootsAmmo(statusType)
  const ammoElement = shoots ? bonusElement(bonuses, 'attackElement', 'ammo') : undefined
  const ammoPiece = worn.find((w) => w.source === 'ammo')

  const rightRange =
    (rightPiece?.item.range ?? 0) +
    bonusValue(bonuses, 'attackRange') +
    (shoots ? bonusValue(bonuses, 'attackRange', 'ammo') : 0)
  const leftRange = (leftPiece?.item.range ?? 0) + bonusValue(bonuses, 'attackRange', 'leftWeapon')

  return {
    right: { ...right, element: ammoElement ?? right.element },
    left,
    statusType,
    dual,
    arrowAtk: ammoPiece?.item.attack ?? 0,
    rangeCells: Math.max(1, rightRange, leftRange)
  }
}

function held(piece: WornPiece | undefined, flatAtk: number, element: Element | undefined): HeldWeapon {
  return {
    atk: Math.min(Math.max((piece?.item.attack ?? 0) + flatAtk, 0), USHORT_MAX),
    level: piece?.item.weaponLevel ?? 0,
    type: piece?.item.weaponType ?? 'Fist',
    element: element ?? 'Neutral',
    refine: piece?.piece.refine ?? 0
  }
}
