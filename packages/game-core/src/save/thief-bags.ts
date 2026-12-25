import { invalidateRatesInDraft } from '../background/rates.ts'
import { homunculusRow } from '../companions/homunculus.ts'
import type { GameData } from '../data/game-data.ts'
import { putChangedCharacter } from '../engine/command-kit.ts'
import { storeItem } from '../engine/draft.ts'
import type { Draft } from '../engine/draft.ts'
import { isUsableItem } from '../items/consumables.ts'
import { requiredItems } from '../skills/pipeline.ts'
import type { Character, SkillRule } from '../state/types.ts'
import { tuning } from '../tuning.ts'

/** `TF_STEAL` in `skills.json`. */
const STEAL = 50

/**
 * Up to 0.3.0 Steal put what it took into the thief's own bag: junk, cards and gear piled up there until the thief was
 * too heavy to rest or to fight, and gear could not even be taken out by hand. Stolen items now go into the shared
 * storage (party/loot.ts `storeLoot`); this frees the bags that were filled before, when a save is loaded.
 *
 * A bag does not say where a thing came from, so only what has no use there moves (coordinator, 2026-12-26). It stays when
 * the character has no Steal; when the item can be used (stolen healing items too) or is ammunition; when the restock list
 * or an item rule names it (rules of saved sets and switched-off ones too); when a skill of its job, a learned or a copied
 * one uses it up; when its companions eat it. Nothing is sold: no auto-sell rule is asked. Idempotent.
 */
export function freeThiefBags(draft: Draft, data: GameData): string[] {
  const repairs: string[] = []
  for (const character of Object.values(draft.state.characters)) {
    if (!canSteal(character, data)) continue
    const useful = usefulItems(character, draft, data)
    const carried = { ...character.carried }
    let moved = 0
    for (const [key, amount] of Object.entries(character.carried)) {
      const itemId = Number(key)
      const item = data.item(itemId)
      if (item === undefined || item.type === 'Ammo' || isUsableItem(item) || useful.has(itemId)) continue
      if (!Number.isSafeInteger(amount) || amount <= 0) continue
      // Every piece of gear becomes a record of its own: an amount no thief can have reached is left alone.
      if ((item.type === 'Weapon' || item.type === 'Armor') && amount > tuning.maxItemAmount) continue
      storeItem(draft, data, itemId, amount)
      delete carried[itemId]
      moved += amount
    }
    if (moved === 0) continue
    putChangedCharacter(draft, data, { ...character, carried })
    invalidateRatesInDraft(draft, character.partyId)
    repairs.push(`Moved ${moved} stolen items out of the bag of ${character.name} into the storage`)
  }
  return repairs
}

/** Steal is in the tree of its job or of the one it was before its rebirth, or it was learned. */
function canSteal(character: Character, data: GameData): boolean {
  if ((character.skills[STEAL] ?? 0) > 0) return true
  return [character.job, character.rebornFrom].some((job) => job != null && data.skillTree(job)?.skills.some((entry) => entry.skillId === STEAL) === true)
}

/** Items the character's own lists, skills and companions use. */
function usefulItems(character: Character, draft: Draft, data: GameData): Set<number> {
  const items = new Set<number>(character.restock.map((rule) => rule.itemId))
  const skills = new Set<number>(Object.keys(character.skills).map(Number))
  for (const entry of data.skillTree(character.job)?.skills ?? []) skills.add(entry.skillId)
  if (character.copiedSkill) skills.add(character.copiedSkill.skillId)
  const rules: SkillRule[] = [...character.skillRules, ...(character.loadouts ?? []).flatMap((set) => set.rules ?? [])]
  for (const { then } of rules) {
    if (then.kind === 'item') items.add(then.itemId)
    if (then.kind === 'skill') skills.add(then.skillId)
  }
  const homunculus = character.homunculus == null ? undefined : homunculusRow(data, character.homunculus.kind)
  if (homunculus !== undefined) {
    items.add(homunculus.foodItemId)
    for (const entry of homunculus.skills) skills.add(entry.skillId)
  }
  const pet = character.petId == null ? undefined : draft.state.account.pets?.[character.petId]
  const food = pet === undefined ? null : (data.pet(pet.mobId)?.foodItemId ?? null)
  if (food !== null) items.add(food)
  for (const skillId of skills) {
    const skill = data.skill(skillId)
    for (let level = 1; skill !== undefined && level <= skill.maxLevel; level++) for (const item of requiredItems(skill, level)) items.add(item.itemId)
  }
  return items
}
