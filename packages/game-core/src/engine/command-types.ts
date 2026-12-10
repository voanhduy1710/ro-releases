import type { Stat, Stats } from '@ro-idle/game-data'
import type { BossList } from '../bosses/queue-types.ts'
import type { PresetCommand } from '../presets.ts'
import type { RoamCommand } from '../roam.ts'
import type { BuildPlanPresetId } from '../character/build-plan-presets.ts'
import type { GameEvent } from '../fight/events.ts'
import type { CompanionCommand } from '../companions/command-types.ts'
import type { AutoSellRule, BuildPlan, Character, CharacterId, GameState, ItemInstanceId, PartyId, RestockRule, SkillRule, WornSlot } from '../state/types.ts'

/**
 * Everything the player can do, as plain records handed to `applyCommand`. The app is written against this list.
 * Later stages add kinds.
 */
export type Command =
  | RoamCommand
  | PresetCommand
  | { kind: 'setBossQueue'; partyId: PartyId; list: BossList }
  | { kind: 'saveBossList'; list: BossList }
  | { kind: 'deleteBossList'; name: string }
  /**
   * Makes a level 1 Novice with full HP and SP, and a party of its own that belongs to Prontera and has no map
   * to farm yet. Refused when every character slot is used.
   */
  | {
      kind: 'createCharacter'
      name: string
      gender: Character['gender']
      hair: Character['hair']
      /** Owner 2026-12-01: six manual stats, costing exactly the 48 starting points. Omitted: legacy all-1 start. */
      startingStats?: Stats
      /**
       * The build plan the character starts with: a preset's id (`build-plan-presets.ts`) or a plan of its own.
       * Owner 2026-12-01: the creation screen sends no plan; it can be chosen later in the existing roster editor.
       * When left out the character starts with an empty plan. The optional explicit plan remains compatible. An
       * unknown preset or a malformed plan refuses the whole command (`invalidInput`, field `buildPlan`). The 48
       * starting points are allocated by hand; the plan spends points earned later.
       */
      buildPlan?: BuildPlanPresetId | BuildPlan
      /**
       * `trainingGround` (owner's start of the game, 2026-11-30; the app always sends it): the party starts on the
       * Novice Training Grounds' field `new_1-3`, farming it, with `new_1-1` as its home (world/training-ground.ts).
       * Left out: idle in Prontera as before, so tests, benches and the pinned self-test keep their start.
       */
      start?: 'trainingGround'
    }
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
   * The city list (owner, 2026-11-30): sends a party to a town to stay; see `sendPartyToTown` in
   * engine/command-party.ts. Same travel rules as `setPartyMap`.
   */
  | { kind: 'sendPartyToTown'; partyId: PartyId; town: string }
  /**
   * Chooses the job a character works toward (owner, 2026-11-30): the character's party is warped at once and for
   * free to the town of that job's guild (jobs/job-guilds.ts), and the job's checklist is shown. `toJob: null`
   * forgets the choice and moves nobody. Refused with `unknownJob`, `alreadyChanging`, `rule`: `noJobChange`,
   * `wrongJob`, `wrongGender`, `wrongRebirthPath`. Nothing is paid; the change itself is `startJobChange`.
   */
  | { kind: 'chooseJob'; characterId: CharacterId; toJob: string | null }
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
   * Sells many things out of the shared storage at once, all or nothing: `stacks` (each item at most once, an
   * amount it holds) and `pieceIds` (each at most once). Refused, selling nothing, if any line would be refused by
   * `sell` (a worn piece: `pieceWorn`; `notInStorage`, `notEnoughInStorage`, `rule: cannotSell`), or with
   * `invalidInput` on `pieceIds` for a refined or carded piece unless `refinedOrCarded` is true (the player ticked it).
   */
  | { kind: 'sellMany'; stacks: { itemId: number; amount: number }[]; pieceIds: ItemInstanceId[]; refinedOrCarded?: boolean }
  /**
   * Retired stage 3 stand-in, kept so old senders still type-check: always refused with `rule: useStartJobChange`
   * (use `startJobChange`). The state is unchanged.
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
  /** Move selected stack quantities from shared storage atomically; amounts are additions to carried items. */
  | { kind: 'carryMany'; characterId: CharacterId; stacks: { itemId: number; amount: number }[] }
  /**
   * Sets the exp and drop rates, in percent of the real game's (100 = 1×). Not a player's choice: the app sends it
   * only to apply the owner's rates read from the online database, with `from` = the server's `updated_at` text
   * (kept as `settings.ratesFrom`, 1 to 64 characters). Without `from` the rates count as not from the server.
   */
  | { kind: 'setRates'; expRate: number; dropRate: number; from?: string }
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
   * carried items go into it. The party loses the member; a fight it was in is lost (owner decision L3,
   * `loseFightOnChange`); a party left with no member becomes idle. Ids are not reused.
   */
  | { kind: 'deleteCharacter'; characterId: CharacterId }
  /** Makes an empty idle party in Prontera. Any number of parties may exist. */
  | { kind: 'createParty'; name: string }
  | { kind: 'renameParty'; partyId: PartyId; name: string }
  /**
   * Changes a character's hair style, hair colour and clothes colour (stage 6 Task 8); free. A field left out stays
   * as it is. Each is a whole number from 0 to 999 (`invalidInput` with the field's name otherwise); a colour or style
   * without art is drawn with the sheet's own colours.
   */
  | { kind: 'setLook'; characterId: CharacterId; hairStyle?: number; hairColor?: number; clothesColor?: number }
  /**
   * Removes a party; its members are left without a party. A fight it is in is lost first (owner decision L3,
   * `loseFightOnChange`): its standing members die and pay the death penalty.
   */
  | { kind: 'disbandParty'; partyId: PartyId }
  /**
   * Moves a character to a party (`null`: to none, where it does nothing). Works at any time; a fight the party it
   * leaves is in is lost (owner decision L3, `loseFightOnChange`: the standing members die, pay the death penalty, and
   * the party wipes to its town). The party it joins loses nothing (owner answer 2026-11-30): a fight there runs on and
   * the newcomer fights from the next one. Refused with `partyFull` at 12 members.
   * Refused with `rule: changingJob` for a character waiting for its job change (stage 5 Task 14).
   */
  | { kind: 'assignToParty'; characterId: CharacterId; partyId: PartyId | null }
  /**
   * Replaces a character's build plan (stat and skill steps spent on in order at every level up) and spends the
   * points already waiting. A skill the job lacks stays in the plan and is skipped. Gear is never touched.
   */
  | { kind: 'setBuildPlan'; characterId: CharacterId; plan: BuildPlan }
  /**
   * Replaces the auto-sell rule list: what the storage keeps of a plain item, the rest being sold the moment it
   * arrives. Refused with `rule: notSellableByRule` (a card, equipment, a pet egg), `rule: cannotSell` (NPCs do not
   * buy it), `unknownItem` or `invalidInput` (not whole numbers, `keep` below 0, an item twice, too many rules).
   */
  | { kind: 'setAutoSellRules'; rules: AutoSellRule[] }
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
   * Puts one card from the shared storage into the first free slot of a piece of equipment, worn or not, for good
   * (there is no removal, `tuning.cardRemoval`). Never fails by chance. The `cardSlotted` event comes back in
   * `CommandResult.events`. Refused with `notInStorage` (no such piece), `notEquipment`, `noSuchCard` (not a card),
   * `notEnoughInStorage` (the storage has none of the card), `wrongSlot` or `noFreeCardSlot`.
   */
  | { kind: 'slotCard'; pieceId: ItemInstanceId; cardItemId: number }
  /**
   * Opens up to `amount` boxes (items with an `openGroup` effect, stage 6 Task 7) from the shared storage in one go;
   * what they give goes into the shared storage (equipment as pieces), summarised in ONE `boxesOpened` event in
   * `CommandResult.events` (plus the `autoSold` events of items an auto-sell rule sells). A box that comes out of a
   * box stays closed. Refused with `unknownItem`, `notABox`, `invalidInput` (`amount` not 1 to `tuning.maxBoxesPerCommand`)
   * or `notEnoughInStorage` (fewer boxes than `amount`).
   */
  | { kind: 'openBoxes'; itemId: number; amount: number }
  /**
   * Starts a job change by the table of `jobs/job-change-table.ts` (stage 5 Task 14): the items are taken from the
   * shared storage and the zeny from the purse at once, the character leaves its party for the wait (a fight the
   * party is in is lost, owner decision L3, `loseFightOnChange`), and after the row's wait (game time) it is `toJob`
   * at job level 1 and goes back to that party if it still exists (or is made again) and has room (owner 2026-12-11,
   * `jobChangeRejoined` / `jobChangeNotRejoined`); `advance` finishes it. A row with no wait (the transcendent path) is
   * finished at once. The `jobChangeStarted` (and then `jobChanged`) events come back in `CommandResult.events`.
   * Refused with `unknownJob`, `alreadyChanging`, `jobLevelTooLow`, `unspentSkillPoints`, `notEnoughZeny`,
   * `missingItems`, or `rule`: `noJobChange` (no row leads there), `wrongJob` (not from this job), `wrongGender`,
   * `wrongRebirthPath`, `baseLevelTooLow`, `basicSkillTooLow`.
   */
  | { kind: 'startJobChange'; characterId: CharacterId; toJob: string }
  /**
   * Rebirth (npc/jobs/valkyrie.txt): a normal 2nd job at base level 99 and job level 50 pays 1,285,000 zeny and
   * after 8 hours is a Novice High at base and job level 1 with 100 stat points. The same as `startJobChange` to
   * `Novice_High`, with the same refusals.
   */
  | { kind: 'rebirth'; characterId: CharacterId }
  /**
   * Marks an MVP boss timer (`key` = `${map}:${mobId}`, stage 6 Task 3) as watched or not; a watched boss will raise
   * an alert when it respawns. Refused with `unknownBoss` or `invalidInput`.
   */
  | { kind: 'watchBoss'; key: string; watched: boolean }
  /**
   * Unlocks an arrow type for the account (stage 5 Task 15) by handing in one `sourceItemId` from the storage (the
   * arrow itself for the one arrow no recipe makes). Refused with `rule: noArrowCrafter` (nobody knows Arrow
   * Crafting), `rule: alreadyUnlocked`, `rule: wrongSource`, `missingItems` or `unknownItem`.
   */
  | { kind: 'unlockArrow'; arrowItemId: number; sourceItemId: number }
  /**
   * Releases a party waiting in town (stage 4 Task 4, `party/wipe.ts`), held after three wipes in a row or because a
   * restock failed: its wipe streak is 0 and it sets out for its map (served again first when a restock is
   * missing). Refused with `unknownParty`, or `rule: notHeld` for a party that is not held.
   */
  | { kind: 'resumeParty'; partyId: PartyId }
  /**
   * Sends a party to hunt an MVP boss (stage 6 Task 3, `bosses/hunt.ts`; `key` = `${map}:${mobId}`): it travels to
   * the boss's map, fights the boss at a fight start while it is alive and farms the map while it is not, then goes
   * back to the map it farmed before; `auto` keeps it there to fight the boss at every respawn. Refused with
   * `unknownParty`, `unknownBoss`, `invalidInput`, `rule: bossHunted` (another party hunts it) or `noRoute`.
   */
  | { kind: 'huntBoss'; partyId: PartyId; key: string; auto: boolean }
  /**
   * Calls a party's boss hunt off: it goes back to the map it farmed before. Refused with `unknownParty`,
   * `rule: notHunting` or `noRoute`.
   */
  | { kind: 'cancelBossHunt'; partyId: PartyId }
  /** Pets, homunculus and mercenaries (stage 6 Tasks 4b, 5, 6): see `companions/command-types.ts`. */
  | CompanionCommand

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
  /** The piece has as many cards as it has slots (`slots`; 0 for a piece without slots). From `slotCard`. */
  | { kind: 'noFreeCardSlot'; pieceId: ItemInstanceId; slots: number; message: string }
  /** The card goes into another kind of equipment than this piece (a weapon card into a shield). */
  | { kind: 'wrongSlot'; pieceId: ItemInstanceId; cardItemId: number; message: string }
  /** The item named as a card is not a card, or does not exist. */
  | { kind: 'noSuchCard'; cardItemId: number; message: string }
  /** The piece's item is not a weapon or armour, so it takes no cards. */
  | { kind: 'notEquipment'; itemId: number; message: string }
  /** The item has no `openGroup` effect, so `openBoxes` cannot open it. */
  | { kind: 'notABox'; itemId: number; message: string }
  /** The character's job level is below what the job change asks (`need`). */
  | { kind: 'jobLevelTooLow'; need: number; have: number; message: string }
  /** The shared storage lacks hand-in items of a job change: each line is one item it has too few of. Nothing was taken. */
  | { kind: 'missingItems'; missing: { itemId: number; need: number; have: number }[]; message: string }
  /** The character still has skill points to spend; a job change waits for them (npc/jobs/2-1/knight.txt:132). */
  | { kind: 'unspentSkillPoints'; skillPoints: number; message: string }
  /** The character is already waiting for a job change. */
  | { kind: 'alreadyChanging'; toJob: string; readyAtMs: number; message: string }
  /** The key names no fixed MVP boss spawn of the data. */
  | { kind: 'unknownBoss'; key: string; message: string }
  /** The character's base level is below what the mercenary grade needs (`need`). From `hireMercenary`. */
  | { kind: 'baseLevelTooLow'; need: number; have: number; message: string }
  /** The character's loyalty with the mercenary guild is below what the grade needs (`need`). From `hireMercenary`. */
  | { kind: 'loyaltyTooLow'; need: number; have: number; message: string }

/** The state after the command, or the very state given when it was refused. */
export type CommandResult = {
  notices?: string[]
  state: GameState
  error: CommandError | null
  /** What the command made happen, for the commands that roll dice (refine); left out by the others. */
  events?: GameEvent[]
}
