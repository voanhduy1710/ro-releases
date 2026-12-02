import { isHairStyleRemoved, STATS } from '@ro-idle/game-data'
import { queueCommand, stopQueue } from '../bosses/queue.ts'
import { presetCommand } from '../presets.ts'
import { roamCommand, stopRoam } from '../roam.ts'
import { spendTimeBank } from '../time-bank.ts'
import type { Stat } from '@ro-idle/game-data'
import { createCharacter as newCharacter } from '../character/create.ts'
import { creationProblem, startingAllocation, startingStatsProblem } from '../character/creation-rules.ts'
import { checkBuildPlan } from '../character/build-plan.ts'
import { buildPlanPreset } from '../character/build-plan-presets.ts'
import { changeJob } from '../character/job-change.ts'
import { isRuleError } from '../character/rule-error.ts'
import { learnSkill } from '../character/skill-points.ts'
import { raiseStat } from '../character/stat-points.ts'
import type { GameData } from '../data/game-data.ts'
import { withFullHpSp } from '../derive/hp-sp.ts'
import type { BuildPlan, Character, GameState, Party, RuleError } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import { debugGiveItem, debugSetLevel } from './command-debug.ts'
import { carryItem, debugSetSkill, debugUnlockArrow, equipAmmo, resetSkills, resetStats, setSkillRules } from './command-rules.ts'
import { equip, unequip } from './command-gear.ts'
import { sendPartyToTown, setPartyMap } from './command-party.ts'
import { chooseJob } from '../jobs/choose-job.ts'
import { buy, debugGiveZeny, sell, sellMany, setRestock } from './command-shop.ts'
import { characterOf, invalid, isWhole, putChangedCharacter, refuse, ruleRefusal, unknownCharacter } from './command-kit.ts'
import type { Command, CommandResult } from './command-types.ts'
import '../skills/all.ts'
import { openDraft, putCharacter, putParty, storeItem } from './draft.ts'
import type { Draft } from './draft.ts'
import { playerFighter } from './fighter.ts'
import { assignToParty, createParty, disbandParty, renameParty } from '../account/party-admin.ts'
import { setLook } from './command-look.ts'
import { buySlot, deleteCharacter } from '../account/roster.ts'
import { copyBuildPlan, setBuildPlan } from './command-build-plan.ts'
import { setAutoSellRules } from '../storage/command-auto-sell.ts'
import { combineOre, refine } from '../gear/refine.ts'
import { slotCard } from '../gear/cards.ts'
import { openBoxes } from '../items/boxes.ts'
import { setPartyOptions } from './command-party-options.ts'
import { startJobChange, startRebirth } from '../jobs/job-change.ts'
import { watchBoss } from '../bosses/command-watch.ts'
import { cancelBossHunt, dropHuntsAfterCommand, huntBoss } from '../bosses/hunt.ts'
import { unlockArrow } from '../arrows.ts'
import { applyCompanionCommand } from '../companions/commands.ts'
import { resetStreakAfterCommand, resumeParty } from '../party/wipe.ts'
import { invalidateRatesAfterCommand } from '../background/rates.ts'
import { TRAINING_GROUND } from '../world/training-ground.ts'
import { searchMs } from '../world/crowding.ts'

/**
 * A player action. Never throws for something the player (or a faulty caller) asked for: a refused command gives
 * back the very state it was given and the reason. The state given is never changed; the new state shares every
 * part the command did not touch.
 */
export function applyCommand(state: GameState, data: GameData, command: Command): CommandResult {
  const result = dispatch(state, data, command)
  if (result.error !== null || result.state === state) return result
  // A redemption advances time; it is not a gear/map intervention that forgives an existing wipe streak.
  if (command.kind === 'spendTimeBank') return result
  // Stage 4 Task 4: the player did something about a party's wipes (party/wipe.ts), checked once for every command.
  // Stage 6 Task 3: a party sent away from its boss's map has given up its hunt (bosses/hunt.ts).
  const hunts = dropHuntsAfterCommand(state, result.state, data)
  const reset = resetStreakAfterCommand(state, hunts, command)
  // Stage 4 Task 6: a command that touched a party, its members, their worn pieces or pets, or the game's rates
  // throws the party's measured rates away at once (background/rates.ts), by the same before/after comparison.
  const after = invalidateRatesAfterCommand(state, reset)
  return after === result.state ? result : { ...result, state: after }
}

function dispatch(state: GameState, data: GameData, command: Command): CommandResult {
  // Commands may come from saved input or from outside TypeScript, so the shape is checked, not trusted.
  const kind: unknown = typeof command === 'object' && command !== null ? command.kind : undefined
  switch (command?.kind) {
    case 'spendTimeBank':
      return spendTimeBank(state, data, command.ms)
    case 'setRoam':
    case 'stopRoam':
      return roamCommand(state, data, command)
    case 'saveLoadout':
    case 'applyLoadout':
    case 'deleteLoadout':
    case 'saveParty':
    case 'applySavedParty':
    case 'deleteSavedParty':
      return presetCommand(state, data, command)
    case 'setBossQueue':
    case 'saveBossList':
    case 'deleteBossList':
      return queueCommand(state, data, command)
    case 'createCharacter':
      return createCharacter(state, data, command)
    case 'raiseStat':
      if (!STATS.includes(command.stat)) return invalid(state, 'stat', 'There is no such stat.')
      return changeCharacter(state, data, command.characterId, (character) => raiseStat(character, command.stat as Stat))
    case 'learnSkill':
      return changeCharacter(state, data, command.characterId, (character) => learnSkill(character, command.skillId, data))
    case 'equip':
      return equip(state, data, command)
    case 'unequip':
      return unequip(state, data, command)
    case 'setPartyMap':
      return stopRoam(stopQueue(setPartyMap(state, data, command), command.partyId), command.partyId)
    case 'sendPartyToTown':
      return stopRoam(stopQueue(sendPartyToTown(state, data, command), command.partyId), command.partyId)
    case 'chooseJob':
      return chooseJob(state, data, command)
    case 'setRestock':
      return setRestock(state, data, command)
    case 'buy':
      return buy(state, data, command)
    case 'sell':
      return sell(state, data, command)
    case 'sellMany':
      return sellMany(state, data, command)
    case 'changeJob':
      return becomeJob(state, data, command)
    case 'setDebug':
      if (typeof command.on !== 'boolean') return invalid(state, 'on', 'Debug is on or off.')
      return { state: { ...state, settings: { ...state.settings, debug: command.on } }, error: null }
    case 'setSkillRules':
      return setSkillRules(state, data, command)
    case 'resetStats':
      return resetStats(state, data, command)
    case 'resetSkills':
      return resetSkills(state, data, command)
    case 'equipAmmo':
      return equipAmmo(state, data, command)
    case 'carryItem':
      return carryItem(state, data, command)
    case 'carryMany': {
      if (!Array.isArray(command.stacks) || command.stacks.length === 0) return invalid(state, 'stacks', 'Choose items to move.')
      let next = state
      const seen = new Set<number>()
      for (const stack of command.stacks) {
        if (!stack || seen.has(stack.itemId) || !isWhole(stack.amount, 1, tuning.maxItemAmount)) return invalid(state, 'stacks', 'Choose a positive quantity once per item.')
        seen.add(stack.itemId)
        const amount = (next.characters[command.characterId]?.carried[stack.itemId] ?? 0) + stack.amount
        const moved = carryItem(next, data, { kind: 'carryItem', characterId: command.characterId, itemId: stack.itemId, amount })
        if (moved.error !== null) return { state, error: moved.error }
        next = moved.state
      }
      return { state: next, error: null }
    }
    case 'setRates':
      return setRates(state, command)
    case 'debugGiveItem':
      return debugGiveItem(state, data, command)
    case 'debugSetLevel':
      return debugSetLevel(state, data, command)
    case 'debugSetSkill':
      return debugSetSkill(state, data, command)
    case 'debugUnlockArrow':
      return debugUnlockArrow(state, data, command)
    case 'debugGiveZeny':
      return debugGiveZeny(state, command)
    case 'buySlot':
      return buySlot(state)
    case 'deleteCharacter':
      return deleteCharacter(state, data, command)
    case 'createParty':
      return createParty(state, command)
    case 'renameParty':
      return renameParty(state, command)
    case 'setLook':
      return setLook(state, command)
    case 'disbandParty':
      return disbandParty(state, data, command)
    case 'assignToParty':
      return assignToParty(state, data, command)
    case 'setAutoSellRules':
      return setAutoSellRules(state, data, command)
    case 'setBuildPlan':
      return setBuildPlan(state, data, command)
    case 'copyBuildPlan':
      return copyBuildPlan(state, data, command)
    case 'refine':
      return refine(state, data, command)
    case 'combineOre':
      return combineOre(state, data, command)
    case 'slotCard':
      return slotCard(state, data, command)
    case 'openBoxes':
      return openBoxes(state, data, command)
    case 'startJobChange':
      return startJobChange(state, data, command)
    case 'rebirth':
      return startRebirth(state, data, command)
    case 'watchBoss':
      return watchBoss(state, data, command)
    case 'unlockArrow':
      return unlockArrow(state, data, command)
    case 'setPartyOptions':
      return setPartyOptions(state, command)
    case 'resumeParty':
      return resumeParty(state, data, command)
    case 'huntBoss':
      return stopQueue(huntBoss(state, data, command), command.partyId)
    case 'cancelBossHunt':
      return stopQueue(cancelBossHunt(state, data, command), command.partyId)
    case 'orderTame':
    case 'cancelTame':
    case 'assignPet':
    case 'equipPetAccessory':
    case 'hireMercenary':
    case 'dismissMercenary':
    case 'createHomunculus':
    case 'evolveHomunculus':
    case 'learnHomunculusSkill':
      return applyCompanionCommand(state, data, command)
    default:
      return refuse(state, { kind: 'unknownCommand', message: `There is no command "${String(kind)}".` })
  }
}

function createCharacter(state: GameState, data: GameData, command: Extract<Command, { kind: 'createCharacter' }>): CommandResult {
  const used = Object.keys(state.characters).length
  if (used >= state.account.slots) {
    return refuse(state, { kind: 'noFreeSlot', slots: state.account.slots, message: `All ${state.account.slots} character slots are used.` })
  }
  const locked = creationProblem(state)
  if (locked !== null) return refuse(state, { kind: 'rule', rule: 'characterProgression', message: locked })
  if (command.startingStats !== undefined) {
    const problem = startingStatsProblem(command.startingStats)
    if (problem !== null) return invalid(state, 'startingStats', problem)
  }
  const name = typeof command.name === 'string' ? command.name.trim() : ''
  if (name.length === 0 || name.length > tuning.maxNameLength) {
    return invalid(state, 'name', `A name has 1 to ${tuning.maxNameLength} characters.`)
  }
  if (command.gender !== 'Male' && command.gender !== 'Female') return invalid(state, 'gender', 'The gender is Male or Female.')
  const hair = command.hair
  if (typeof hair !== 'object' || hair === null || !isWhole(hair.style, 0, 999) || !isWhole(hair.color, 0, 999)) {
    return invalid(state, 'hair', 'Hair style and colour are whole numbers.')
  }
  if (isHairStyleRemoved(hair.style, command.gender)) return invalid(state, 'hair', 'That hair style has no art and is not in the game.')
  // Owner decision of 2026-11-23: a chosen build plan (preset id or own plan) is checked before anything is created.
  let chosenPlan: BuildPlan | undefined
  if (command.buildPlan !== undefined) {
    const given = typeof command.buildPlan === 'string' ? buildPlanPreset(command.buildPlan) : command.buildPlan
    const checked = checkBuildPlan(given)
    if ('problem' in checked) return invalid(state, 'buildPlan', given === undefined ? 'There is no such build plan preset.' : checked.problem)
    chosenPlan = checked.plan
  }

  const start: unknown = command.start
  if (start !== undefined && start !== 'trainingGround') return invalid(state, 'start', 'A character starts in Prontera or in the training grounds.')

  const draft = openDraft(state)
  const partyId = `p${state.nextIds.party}`
  let created: Character = {
    ...newCharacter({ id: `c${state.nextIds.character}`, name, gender: command.gender, hair: { style: hair.style, color: hair.color } }),
    equipment: wearStarterKit(draft, data),
    partyId
  }
  // Keep the legacy constructor unchanged when the optional inputs are absent (also used by the pinned proofs).
  if (command.startingStats !== undefined) created = { ...created, ...startingAllocation(command.startingStats) }
  if (chosenPlan !== undefined) created = { ...created, buildPlan: chosenPlan }
  const party: Party = {
    id: partyId,
    name,
    members: [created.id],
    targetMap: null,
    town: tuning.startingTown,
    location: tuning.startingTown,
    activity: { kind: 'idle' },
    encounter: null,
    wipeStreak: 0,
    useKafra: true,
    // Owner's start of the game (2026-11-30): the party is already on the training field, looking for its first monster.
    ...(start === 'trainingGround'
      ? {
          targetMap: TRAINING_GROUND.map,
          town: TRAINING_GROUND.home,
          location: TRAINING_GROUND.map,
          activity: { kind: 'fighting' as const, nextEncounterAtMs: state.clockMs + searchMs(data, TRAINING_GROUND.map) }
        }
      : {})
  }
  draft.state.nextIds = { ...draft.state.nextIds, character: state.nextIds.character + 1, party: state.nextIds.party + 1 }
  putCharacter(draft, withFullHpSp(created, playerFighter(created, draft.state, data)))
  putParty(draft, party)
  // Owner 2026-12-01: creation never runs the preset against the starting grant.
  return { state: draft.state, error: null }
}

/**
 * Puts the starter kit into the shared storage as new pieces and returns them as worn, each in its item's own
 * place. It costs nothing: the purse is not touched.
 */
function wearStarterKit(draft: Draft, data: GameData): Character['equipment'] {
  const equipment: Character['equipment'] = {}
  for (const itemId of tuning.starterKit) {
    const slot = data.item(itemId)?.slotsWorn[0]
    const pieceId = storeItem(draft, data, itemId, 1)[0]
    if (slot !== undefined && slot !== 'accessory' && pieceId !== undefined) equipment[slot] = pieceId
  }
  return equipment
}

/** Runs one of the character rules (which give back the changed character or a refusal) as a command. */
function changeCharacter(
  state: GameState,
  data: GameData,
  characterId: string,
  rule: (character: Character) => Character | RuleError
): CommandResult {
  const character = characterOf(state, characterId)
  if (character === undefined) return unknownCharacter(state, characterId)
  const changed = rule(character)
  if (isRuleError(changed)) return ruleRefusal(state, changed)
  const draft = openDraft(state)
  putChangedCharacter(draft, data, changed)
  return { state: draft.state, error: null }
}

/** The retired stand-in job change: always refused with `useStartJobChange`; the state is untouched. */
function becomeJob(state: GameState, data: GameData, command: Extract<Command, { kind: 'changeJob' }>): CommandResult {
  const character = characterOf(state, command.characterId)
  if (character === undefined) return unknownCharacter(state, command.characterId)
  return ruleRefusal(state, changeJob(character, command.job, state, data))
}

function setRates(state: GameState, command: Extract<Command, { kind: 'setRates' }>): CommandResult {
  if (!isWhole(command.expRate, 0, tuning.maxRatePercent)) return invalid(state, 'expRate', `The exp rate is 0 to ${tuning.maxRatePercent} percent.`)
  if (!isWhole(command.dropRate, 0, tuning.maxRatePercent)) return invalid(state, 'dropRate', `The drop rate is 0 to ${tuning.maxRatePercent} percent.`)
  const { from } = command
  if (from !== undefined && (typeof from !== 'string' || from.length < 1 || from.length > 64)) return invalid(state, 'from', 'The rates source is 1 to 64 characters.')
  const { ratesFrom: _old, ...rest } = state.settings
  const settings = { ...rest, expRate: command.expRate, dropRate: command.dropRate, ...(from !== undefined && { ratesFrom: from }) }
  return { state: { ...state, settings }, error: null }
}
