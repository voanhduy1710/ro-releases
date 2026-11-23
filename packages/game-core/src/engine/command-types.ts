import type { Stat } from '@ro-idle/game-data'
import type { GameEvent } from '../fight/events.ts'
import type { BuildPlan, Character, CharacterId, GameState, ItemInstanceId, PartyId, RestockRule, SkillRule, WornSlot } from '../state/types.ts'

/**
 * Everything the player can do, as plain records handed to `applyCommand`. The app is written against this list.
 * Later stages add kinds.
 */
export type Command =
  /**
   * Makes a level 1 Novice with full HP and SP, and a party of its own that belongs to Prontera and has no map
   * to farm yet. Refused when every character slot is used.
   */
  | { kind: 'createCharacter'; name: string; gender: Character['gender']; hair: Character['hair'] }
  /** Raises one stat by one, paying with stat points. */
  | { kind: 'raiseStat'; characterId: CharacterId; stat: Stat }
  /** Spends one skill point on one level of a skill. */
  | { kind: 'learnSkill'; characterId: CharacterId; skillId: number }
  /**
   * Puts a piece from the shared storage on a character. `slot` may be left out: the item's own place is used
   * (the free accessory place for an accessory). Name `leftHand` to hold a second weapon, or an accessory place
   * to choose the side. Whatever was in the way comes off, except that a two-handed weapon against a shield or
   * second weapon is refused (`rule: handsFull`): take that off first.
   */
  | { kind: 'equip'; characterId: CharacterId; pieceId: ItemInstanceId; slot?: WornSlot }
  /** Takes off what the character wears in one place. The piece stays in the shared storage. */
  | { kind: 'unequip'; characterId: CharacterId; slot: WornSlot }
  /**
   * Sends a party to farm a map, from wherever it is: it walks the shortest route, 2 minutes a map, and a fight in
   * progress is given up without reward. A party standing in a town is served there first (healed and restocked).
   * The party's town becomes the closest town to the new map. `map: null` sends the party home to its town, where
   * it stays. Refused with `unknownParty`, `unknownMap`, `isTown` (towns are not farmed), `noMonsters`, and
   * `noRoute` when no route leads there from where the party is. Naming the map the party is already farming
   * changes nothing.
   */
  | { kind: 'setPartyMap'; partyId: PartyId; map: string | null }
  /**
   * Replaces a character's restock list: how many of which plain items it carries into the field. In town the
   * party tops up to these amounts, from the shared storage first, then from the town's shops; a party that runs
   * out of a listed item on its map goes to town by itself. An amount of 0 switches a line off.
   */
  | { kind: 'setRestock'; characterId: CharacterId; rules: RestockRule[] }
  /**
   * Buys a plain item or a piece of equipment that some NPC shop sells, at the lowest shop price (less the
   * account's Discount), into the shared storage; it works from anywhere. Refused with `notSold` or
   * `notEnoughZeny`.
   */
  | { kind: 'buy'; itemId: number; amount: number }
  /**
   * Sells to an NPC out of the shared storage for `Item.sell` (plus the account's Overcharge): `amount` of a
   * plain item, or one piece of equipment that nobody wears (`pieceWorn`). Refused with `rule: cannotSell` for
   * an item NPCs do not buy.
   */
  | { kind: 'sell'; itemId: number; amount: number }
  | { kind: 'sell'; pieceId: ItemInstanceId }
  /**
   * Stand-in until stage 5's job quests: changes a Novice at job level 10 with Basic Skill 9 into a 1st job at
   * once (one of `jobChangeOptions`). Job level 1, job exp 0, skill points kept, HP and SP filled; worn pieces
   * the new job may not wear come off. Anything else is refused with `rule: notYet`.
   */
  | { kind: 'changeJob'; characterId: CharacterId; job: string }
  /** Switches the debug commands on or off. */
  | { kind: 'setDebug'; on: boolean }
  /**
   * Replaces a character's rule list ("when to do what"). The list is checked for its shape only; a rule naming a
   * skill the character has not learned or an item it does not carry is kept and skipped when its turn comes.
   */
  | { kind: 'setSkillRules'; characterId: CharacterId; rules: SkillRule[] }
  /** Puts every stat back to 1 and returns the stat points. Free, as often as wanted. */
  | { kind: 'resetStats'; characterId: CharacterId }
  /** Forgets every skill bought with skill points and returns the points. Free, as often as wanted. */
  | { kind: 'resetSkills'; characterId: CharacterId }
  /**
   * Chooses the ammunition a character shoots (`itemId` of an unlocked arrow type), or none (`null`). Unlocked
   * ammunition is unlimited and weighs nothing. Refused with `rule: notUnlocked`, or with the reason it does not
   * fit (`rule: wrongAmmo` without the right weapon in hand). Taking the weapon off puts the ammunition away.
   */
  | { kind: 'equipAmmo'; characterId: CharacterId; itemId: number | null }
  /**
   * Sets how many of a plain item (a potion) a character carries into the field; the difference comes out of the
   * shared storage or goes back into it. Refused with `notEnoughInStorage`, or `rule: overweight` when the
   * character could not carry it.
   */
  | { kind: 'carryItem'; characterId: CharacterId; itemId: number; amount: number }
  /** Sets the exp and drop rates, in percent of the real game's (100 = 1×). */
  | { kind: 'setRates'; expRate: number; dropRate: number }
  /**
   * Debug only: puts items into the shared storage. `amount` defaults to 1; `refine` and `cards` apply to
   * equipment. Refused unless `settings.debug` is on.
   */
  | { kind: 'debugGiveItem'; itemId: number; amount?: number; refine?: number; cards?: number[] }
  /**
   * Debug only: sets a character's base level, and optionally its job level and job. Exp bars go to 0, stat
   * points are what that level has earned minus what the stats cost (the stats are reset to 1 if they cost
   * more), HP and SP are filled. With a new job the job level defaults to 1 and the skill points are the new
   * job's. Refused unless `settings.debug` is on.
   */
  | { kind: 'debugSetLevel'; characterId: CharacterId; baseLevel: number; jobLevel?: number; job?: string }
  /**
   * Debug only: sets the level of a skill (0 forgets it) without spending skill points or asking for what the
   * skill tree needs. Refused for a skill that is not in this version and for a level above the skill's highest.
   */
  | { kind: 'debugSetSkill'; characterId: CharacterId; skillId: number; level: number }
  /** Debug only: unlocks an ammunition type for the account, as crafting it once will in stage 5. */
  | { kind: 'debugUnlockArrow'; itemId: number }
  /** Debug only: puts zeny into the purse. */
  | { kind: 'debugGiveZeny'; amount: number }
  /** Buys one more character slot for `tuning.slotPriceZeny`. Refused with `slotLimit` or `notEnoughZeny`. */
  | { kind: 'buySlot' }
  /**
   * Deletes a character for good. Worn pieces stay in the shared storage (they were never anywhere else) and the
   * carried items go into it. The party loses the member; a fight it was in ends with no reward (HP and SP of its
   * fighters are kept); a party left with no member becomes idle. Ids are not reused.
   */
  | { kind: 'deleteCharacter'; characterId: CharacterId }
  /** Makes an empty idle party in Prontera. Any number of parties may exist. */
  | { kind: 'createParty'; name: string }
  | { kind: 'renameParty'; partyId: PartyId; name: string }
  /** Removes a party; its members are left without a party. Its fight ends with no reward. */
  | { kind: 'disbandParty'; partyId: PartyId }
  /**
   * Moves a character to a party (`null`: to none, where it does nothing). Works at any time; the fights of both
   * parties end with no reward. Refused with `partyFull` at 12 members.
   */
  | { kind: 'assignToParty'; characterId: CharacterId; partyId: PartyId | null }
  /**
   * Replaces a character's build plan (stat and skill steps spent on in order at every level up) and spends the
   * points already waiting. A skill the job lacks stays in the plan and is skipped. Gear is never touched.
   */
  | { kind: 'setBuildPlan'; characterId: CharacterId; plan: BuildPlan }
  /** Copies both lists of one character's build plan onto another's, then spends the points waiting there. */
  | { kind: 'copyBuildPlan'; fromCharacterId: CharacterId; toCharacterId: CharacterId }
  /**
   * Refines one piece of equipment, worn or not, from anywhere: up to `times` tries, each paying the fee and one
   * ore (Phracon and Emveretarcon are bought on the spot when the storage has none). Stops early when the piece
   * reaches +10, is destroyed, or the ore or zeny runs out; with `stopAtSafeLimit` it never tries a step that can
   * fail. A Whitesmith in the roster with Weapon Refine does weapons for free when that is at least as likely to
   * succeed. What each try did comes back in `CommandResult.events` (`refined`, `refineFailed`). Refused with
   * `notInStorage`, `notRefinable`, `maxRefine`, `noOre` or `notEnoughZeny` when not even the first try can be made.
   */
  | { kind: 'refine'; pieceId: ItemInstanceId; times: number; stopAtSafeLimit: boolean }
  /**
   * Makes up to `amount` Oridecon (984) or Elunium (985) from 5 rough ores each (npc/merchants/refine.txt:251-271),
   * as many as the storage's rough ores allow. Refused with `notEnoughInStorage` when not even one can be made.
   */
  | { kind: 'combineOre'; oreItemId: 984 | 985; amount: number }
  /**
   * Sets how a party travels. `useKafra`: trips may take Kafra teleports (each member pays the price) when the
   * account can pay the whole route; off, every trip is on foot. Refused with `unknownParty`.
   */
  | { kind: 'setPartyOptions'; partyId: PartyId; useKafra: boolean }

/**
 * Why a command was refused. `applyCommand` returns one of these instead of throwing, and leaves the state as
 * it was. `message` is plain English for a log or a toast; the app should decide by `kind`.
 */
export type CommandError =
  /** The command has no `kind` this version knows. */
  | { kind: 'unknownCommand'; message: string }
  /** A field of the command has a value that makes no sense (wrong type, out of range, empty name). */
  | { kind: 'invalidInput'; field: string; message: string }
  | { kind: 'unknownCharacter'; characterId: string; message: string }
  /** Every character slot the account owns is used. */
  | { kind: 'noFreeSlot'; slots: number; message: string }
  /** The account already owns the most slots there are. */
  | { kind: 'slotLimit'; slots: number; max: number; message: string }
  /** The party already has the most members it can have. */
  | { kind: 'partyFull'; partyId: PartyId; max: number; message: string }
  | { kind: 'unknownParty'; partyId: string; message: string }
  | { kind: 'unknownMap'; map: string; message: string }
  /** The map is a town: parties are served there, they do not farm it. */
  | { kind: 'isTown'; map: string; message: string }
  /** No route of warps leads from where the party is (`from`) to the map. */
  | { kind: 'noRoute'; from: string; map: string; message: string }
  /** No NPC shop sells the item. */
  | { kind: 'notSold'; itemId: number; message: string }
  /** The purse holds `have`; the purchase costs `need`. */
  | { kind: 'notEnoughZeny'; need: number; have: number; message: string }
  /** A character is wearing the piece that was to be sold. */
  | { kind: 'pieceWorn'; pieceId: string; characterId: CharacterId; message: string }
  /** The map exists but has no monsters a party can fight. */
  | { kind: 'noMonsters'; map: string; message: string }
  | { kind: 'unknownItem'; itemId: number; message: string }
  | { kind: 'unknownJob'; job: string; message: string }
  /** No piece with that id is in the shared storage. */
  | { kind: 'notInStorage'; pieceId: string; message: string }
  /** Another character is wearing that piece. */
  | { kind: 'wornByOther'; pieceId: string; characterId: CharacterId; message: string }
  /** The shared storage holds fewer of the item than the command needs; `have` is what it holds. */
  | { kind: 'notEnoughInStorage'; itemId: number; have: number; message: string }
  /** Nothing is worn in the place named. */
  | { kind: 'nothingWorn'; slot: string; message: string }
  /** A debug command while `settings.debug` is off. */
  | { kind: 'debugOff'; message: string }
  /**
   * A rule of the game said no: `rule` is the rule's own reason (`not-enough-points`, `stat-at-max`,
   * `wrongJob`, `levelTooLow`, `handsFull`, `no-skill-points`, `requirement`, `notUnlocked`, `wrongAmmo`,
   * `overweight`, `cannotSell`, `notYet` …).
   */
  | { kind: 'rule'; rule: string; message: string }
  /** The item cannot be refined at all (not equipment, or flagged so in the data). */
  | { kind: 'notRefinable'; itemId: number; message: string }
  /** The piece is already at the highest refine level. */
  | { kind: 'maxRefine'; pieceId: ItemInstanceId; message: string }
  /** The storage has none of the ore the next refine step needs, and no shop sells it. */
  | { kind: 'noOre'; oreItemId: number; message: string }

/** The state after the command, or the very state given when it was refused. */
export type CommandResult = {
  state: GameState
  error: CommandError | null
  /** What the command made happen, for the commands that roll dice (refine); left out by the others. */
  events?: GameEvent[]
}
