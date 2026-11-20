import type { EquipSlot, Item, WeaponType } from '@ro-idle/game-data'
import type { GameData } from '../data/game-data.ts'
import type { Character, GameState, RuleError, WornSlot } from '../state/types.ts'
import { isTwoHanded, pieceIn, wornPieces } from './worn.ts'
import type { WornPiece } from './worn.ts'

const refuse = (kind: string, message: string): RuleError => ({ kind, message })

/** Weapons a dual wielder may hold in the left hand (`pc_equippoint_sub`, reference/src/map/pc.cpp:1474). */
const DUAL_WIELD_TYPES: readonly WeaponType[] = ['Dagger', '1hSword', '1hAxe']

/** Weapon types each kind of ammunition needs (`pc_isequip`, pc.cpp:1897-1927, with `ammo_check_weapon: yes`). */
const AMMO_WEAPONS: Partial<Record<string, readonly WeaponType[]>> = {
  Arrow: ['Bow', 'Musical', 'Whip'],
  Bullet: ['Revolver', 'Rifle', 'Gatling', 'Shotgun'],
  Shell: ['Revolver', 'Rifle', 'Gatling', 'Shotgun'],
  Grenade: ['Grenade']
}

/** True for characters that can hold a second weapon: the Assassin line, or anyone who knows Lefthand Mastery (pc.cpp:1475). */
function canDualWield(character: Character, data: GameData): boolean {
  const leftHandMastery = data.skillByName('AS_LEFT')
  const learned = leftHandMastery !== undefined && (character.skills[leftHandMastery.id] ?? 0) > 0
  return learned || data.job(character.job)?.equipJob === 'Assassin'
}

/**
 * Says why the character cannot put `item` into `slot`, or null when it can. Whatever is in `slot` now is assumed
 * to come off. Copies `pc_isequip` (pc.cpp:1850-1969) and the place rules of `pc_equipitem` (pc.cpp:12064,
 * 12108-12114), without the parts about statuses and map restrictions.
 *
 * One rule is this game's own: the reference never refuses for a full other hand, it silently takes off what is
 * in the way (pc.cpp:12152-12158). Here a two-handed weapon against a held shield, or a shield / second weapon
 * against a two-handed weapon, is refused with kind `handsFull`, so the caller decides what comes off.
 */
export function canWear(
  character: Character,
  item: Item,
  slot: EquipSlot | WornSlot,
  state: GameState,
  data: GameData
): RuleError | null {
  const place: EquipSlot = slot === 'accessoryLeft' || slot === 'accessoryRight' ? 'accessory' : slot
  const isGear = item.type === 'Weapon' || item.type === 'Armor' || item.type === 'Ammo'
  if (!isGear || item.slotsWorn.length === 0) return refuse('notEquipment', `${item.name} cannot be worn.`)

  // pc.cpp:1882-1887
  if (item.equipLevelMin > 0 && character.baseLevel < item.equipLevelMin) {
    return refuse('levelTooLow', `${item.name} needs base level ${item.equipLevelMin}.`)
  }
  if (item.equipLevelMax > 0 && character.baseLevel > item.equipLevelMax) {
    return refuse('levelTooHigh', `${item.name} can only be worn up to base level ${item.equipLevelMax}.`)
  }
  if (item.gender !== 'Both' && item.gender !== character.gender) {
    return refuse('wrongGender', `${item.name} is for ${item.gender.toLowerCase()} characters.`)
  }

  const worn = wornPieces(character, state, data)
  const ammoError = item.type === 'Ammo' ? checkAmmo(character, item, worn, data) : null
  if (ammoError !== null) return ammoError

  // Job group (`pc_job_can_use_item`, pc.cpp:1771-1792), then job tier (`pc_isItemClass`, pc.cpp:1804-1818).
  const job = data.job(character.job)
  if (job === undefined || (item.jobs !== null && !item.jobs.includes(job.equipJob))) {
    return refuse('wrongJob', `${item.name} cannot be worn by this job.`)
  }
  if (item.tiers !== null && !item.tiers.includes(job.tier)) {
    return refuse('wrongTier', `${item.name} cannot be worn by this kind of job.`)
  }

  // The item must belong in the place asked for; a dual wielder may also put a one-handed weapon in the left hand.
  const asSecondWeapon =
    place === 'leftHand' &&
    item.slotsWorn.length === 1 &&
    item.slotsWorn[0] === 'rightHand' &&
    item.weaponType !== null &&
    DUAL_WIELD_TYPES.includes(item.weaponType) &&
    canDualWield(character, data)
  if (!item.slotsWorn.includes(place) && !asSecondWeapon) {
    return refuse('wrongSlot', `${item.name} does not go there.`)
  }

  return checkHands(item, place, worn)
}

function checkAmmo(character: Character, item: Item, worn: readonly WornPiece[], data: GameData): RuleError | null {
  if (item.ammoType === 'Dagger') {
    // Throwing daggers are for Venom Knife (pc.cpp:1905-1908).
    const venomKnife = data.skillByName('AS_VENOMKNIFE')
    const learned = venomKnife !== undefined && (character.skills[venomKnife.id] ?? 0) > 0
    return learned ? null : refuse('wrongAmmo', `${item.name} needs the Venom Knife skill.`)
  }
  const weapons = item.ammoType === null ? undefined : AMMO_WEAPONS[item.ammoType]
  if (weapons === undefined) return null
  const held = pieceIn(worn, 'rightHand')?.item.weaponType ?? 'Fist'
  return weapons.includes(held) ? null : refuse('wrongAmmo', `${item.name} does not fit the weapon in hand.`)
}

/** A two-handed weapon and anything else in the hands exclude each other. */
function checkHands(item: Item, place: EquipSlot, worn: readonly WornPiece[]): RuleError | null {
  const hands = worn.filter((w) => w.slot === 'leftHand' || w.slot === 'rightHand')
  if (isTwoHanded(item)) {
    // A two-handed weapon already held is the one being swapped out; only a shield or second weapon is in the way.
    const other = hands.find((w) => w.slot === 'leftHand' && !isTwoHanded(w.item))
    if (other !== undefined) {
      return refuse('handsFull', `${item.name} needs both hands; the left hand holds ${other.item.name}.`)
    }
  } else if (place === 'leftHand') {
    const twoHanded = hands.find((w) => isTwoHanded(w.item))
    if (twoHanded !== undefined) return refuse('handsFull', `${twoHanded.item.name} needs both hands.`)
  }
  return null
}
