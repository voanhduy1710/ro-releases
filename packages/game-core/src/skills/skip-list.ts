/**
 * Skills this version leaves out (stage 5, "Skills proposed to leave out"). Each has no handler, so the skill tree
 * shows the reason instead of a Use button. Keys are `aegisName`s of `skills.json`.
 */
export type SkipGroup = 'travel' | 'shops' | 'crafting' | 'soulLink' | 'nothingToActOn' | 'ownerDecides'

export type SkippedSkill = { group: SkipGroup; reason: string }

const TRAVEL = "There is no map to move on; travel is the party's 2 minutes per map."
const SHOPS = 'There is no player market, and drops arrive identified.'
const CRAFTING = 'Crafting is not part of this game; an NPC sells what it would make.'
const SOUL_LINK = 'Needs a Soul Linker, which is not in this game.'

export const skippedSkills: Record<string, SkippedSkill> = {
  // Travel and movement (8)
  AL_TELEPORT: { group: 'travel', reason: TRAVEL },
  AL_WARP: { group: 'travel', reason: TRAVEL },
  MO_BODYRELOCATION: { group: 'travel', reason: TRAVEL },
  TF_BACKSLIDING: { group: 'travel', reason: TRAVEL },
  RG_TUNNELDRIVE: { group: 'travel', reason: TRAVEL },
  WZ_ICEWALL: { group: 'travel', reason: 'There is no map to block; the party fights where it stands.' },
  CG_MOONLIT: { group: 'travel', reason: 'There is no map to move on, so there is nothing to shelter on.' },
  // Stage 6 Task 5: Urgent Escape (`SC_AVOID`) only raises walking speed (status.cpp:8163-8164, 11672-11678).
  HLIF_AVOID: { group: 'travel', reason: 'It only makes the homunculus and its owner walk faster, and nobody walks here.' },

  // Shops and other players (5)
  MC_VENDING: { group: 'shops', reason: SHOPS },
  ALL_BUYING_STORE: { group: 'shops', reason: SHOPS },
  MC_CHANGECART: { group: 'shops', reason: 'Carts have no look in this game, so there is nothing to change.' },
  MC_CARTDECORATE: { group: 'shops', reason: 'Carts have no look in this game, so there is nothing to decorate.' },
  MC_IDENTIFY: { group: 'shops', reason: 'Drops arrive identified.' },

  // Crafting (20)
  BS_IRON: { group: 'crafting', reason: CRAFTING },
  BS_STEEL: { group: 'crafting', reason: CRAFTING },
  BS_ENCHANTEDSTONE: { group: 'crafting', reason: CRAFTING },
  BS_ORIDEOCON: { group: 'crafting', reason: CRAFTING },
  BS_DAGGER: { group: 'crafting', reason: CRAFTING },
  BS_SWORD: { group: 'crafting', reason: CRAFTING },
  BS_TWOHANDSWORD: { group: 'crafting', reason: CRAFTING },
  BS_AXE: { group: 'crafting', reason: CRAFTING },
  BS_MACE: { group: 'crafting', reason: CRAFTING },
  BS_KNUCKLE: { group: 'crafting', reason: CRAFTING },
  BS_SPEAR: { group: 'crafting', reason: CRAFTING },
  AM_PHARMACY: { group: 'crafting', reason: CRAFTING },
  AM_TWILIGHT1: { group: 'crafting', reason: CRAFTING },
  AM_TWILIGHT2: { group: 'crafting', reason: CRAFTING },
  AM_TWILIGHT3: { group: 'crafting', reason: CRAFTING },
  ASC_CDP: { group: 'crafting', reason: CRAFTING },
  AL_HOLYWATER: { group: 'crafting', reason: CRAFTING },
  SA_CREATECON: { group: 'crafting', reason: CRAFTING },
  CR_CULTIVATION: { group: 'crafting', reason: CRAFTING },
  TF_PICKSTONE: { group: 'crafting', reason: CRAFTING },

  // Soul Link only (4)
  KN_ONEHAND: { group: 'soulLink', reason: SOUL_LINK },
  HT_POWER: { group: 'soulLink', reason: SOUL_LINK },
  BS_ADRENALINE2: { group: 'soulLink', reason: SOUL_LINK },
  AM_BERSERKPITCHER: { group: 'soulLink', reason: SOUL_LINK },

  // Nothing to act on (17)
  HT_REMOVETRAP: { group: 'nothingToActOn', reason: 'Traps go off at once, so there is none to remove.' },
  HT_SPRINGTRAP: { group: 'nothingToActOn', reason: 'Traps go off at once, so there is none to spring.' },
  HT_TALKIEBOX: { group: 'nothingToActOn', reason: 'Traps go off at once, so there is none to trigger.' },
  RG_GRAFFITI: { group: 'nothingToActOn', reason: 'There is no ground to write on; nothing stays behind.' },
  RG_FLAGGRAFFITI: { group: 'nothingToActOn', reason: 'There is no ground to write on; nothing stays behind.' },
  RG_CLEANER: { group: 'nothingToActOn', reason: 'There is no graffiti to remove.' },
  RG_GANGSTER: { group: 'nothingToActOn', reason: 'There is no one to sit down beside; nothing changes.' },
  WZ_ESTIMATION: { group: 'nothingToActOn', reason: 'Monster data is always shown.' },
  BS_GREED: { group: 'nothingToActOn', reason: 'Loot is picked up automatically.' },
  BS_REPAIRWEAPON: { group: 'nothingToActOn', reason: 'Gear repairs itself.' },
  SA_CASTCANCEL: { group: 'nothingToActOn', reason: 'Monsters have no casts to cancel in this game.' },
  BD_ADAPTATION: { group: 'nothingToActOn', reason: 'Songs stop by themselves.' },
  PF_SOULBURN: { group: 'nothingToActOn', reason: 'Monsters do not spend SP.' },
  SM_MOVINGRECOVERY: { group: 'nothingToActOn', reason: 'Nothing regenerates while moving, because nobody moves.' },
  // Stage 6 Task 6: the mercenary's copies of Remove Trap and Sense (mercenary_removetrap.cpp, mercenary_sense.cpp).
  MA_REMOVETRAP: { group: 'nothingToActOn', reason: 'Traps go off at once, so there is none to remove.' },
  MER_ESTIMATION: { group: 'nothingToActOn', reason: 'It only shows the details of a monster, and monster data is always shown.' },
  AM_REST: { group: 'nothingToActOn', reason: 'The homunculus is always out; Call Homunculus is automatic.' },

  // Owner decides (3)
  SA_ABRACADABRA: { group: 'ownerDecides', reason: 'Half of its outcomes (class change, summons) are outside this game.' },
  HP_BASILICA: { group: 'ownerDecides', reason: 'A zone where nobody can attack would only pause the fight.' },
  CG_HERMODE: { group: 'ownerDecides', reason: 'Only works beside a warp, and there are none here.' },
}
