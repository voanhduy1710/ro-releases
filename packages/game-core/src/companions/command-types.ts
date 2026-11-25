import type { CharacterId } from '../state/types.ts'
import type { MercenaryType } from './types.ts'

/** The companions' commands (stage 6 Tasks 4b, 5, 6); part of `Command`. */
export type CompanionCommand =
  /**
   * Reserves one taming item for `mobId` from the shared storage (taming items come only from drops); it is used
   * the next time that character's party starts a fight against that monster. One order per monster. Refused with
   * `unknownCharacter`, `notEnoughInStorage`, or `rule`: `notAPet` (no pet row, or no taming item), `alreadyOrdered`.
   */
  | { kind: 'orderTame'; characterId: CharacterId; mobId: number }
  /** Drops the order for `mobId`; the taming item goes back into the storage. Refused with `rule: noTameOrder`. */
  | { kind: 'cancelTame'; mobId: number }
  /**
   * Lends a pet of the account to a character (`null`: puts its pet back into its egg). A pet out with another
   * character moves over. Refused with `unknownCharacter` or `rule: unknownPet`.
   */
  | { kind: 'assignPet'; characterId: CharacterId; petId: string | null }
  /**
   * Puts the pet's accessory on it for good, using one from the shared storage. Refused with `rule: unknownPet`,
   * `rule: noAccessory` (its data has none), `rule: alreadyWorn` or `notEnoughInStorage`.
   */
  | { kind: 'equipPetAccessory'; petId: string }
  /**
   * Hires a mercenary of `type` and `grade` (1 to 10) for 30 minutes, paid from the purse (grade 10: from loyalty).
   * With `autoRenew` it is hired again the moment each contract ends. Refused with `unknownCharacter`,
   * `invalidInput`, `baseLevelTooLow`, `loyaltyTooLow`, `notEnoughZeny`, or `rule`: `hasMercenary`, `ownerDead`.
   */
  | { kind: 'hireMercenary'; characterId: CharacterId; type: MercenaryType; grade: number; autoRenew: boolean }
  /** Sends the mercenary away (no loyalty change) and drops the order. Refused with `rule: noMercenary`. */
  | { kind: 'dismissMercenary'; characterId: CharacterId }
  /**
   * An Alchemist or Creator with Bioethics and Call Homunculus uses one Embryo from the storage: a homunculus of a
   * kind rolled among the 8 appears. Refused with `unknownCharacter`, `notEnoughInStorage`, or `rule`:
   * `cannotCreateHomunculus`, `hasHomunculus`.
   */
  | { kind: 'createHomunculus'; characterId: CharacterId }
  /**
   * Evolves the homunculus with one Stone of Sage from the storage, at intimacy 911.00 or more. Refused with
   * `unknownCharacter`, `notEnoughInStorage`, or `rule`: `noHomunculus`, `homunculusDead`, `alreadyEvolved`,
   * `intimacyTooLow`.
   */
  | { kind: 'evolveHomunculus'; characterId: CharacterId }
  /**
   * Raises one skill of the homunculus's tree by one level for one of its skill points (`hom_skillup`,
   * homunculus.cpp:448-475). A skill not known yet must be available first: evolution and intimacy 910.00 for the
   * 4th skill of each kind, the prerequisite levels for the 2nd and 3rd (homunculus_db.yml). Refused with
   * `unknownCharacter`, or `rule`: `noHomunculus`, `homunculusDead`, `notInTree`, `maxLevel`, `needsEvolution`,
   * `intimacyTooLow`, `levelTooLow`, `prerequisite`, `noSkillPoints`.
   */
  | { kind: 'learnHomunculusSkill'; characterId: CharacterId; skillId: number }
