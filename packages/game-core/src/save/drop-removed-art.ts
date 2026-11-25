import { FALLBACK_HAIR_STYLE, isHairStyleRemoved, isItemRemoved, isMonsterRemoved, isPetRemoved } from '@ro-idle/game-data'

type Json = Record<string, unknown>
const isObject = (value: unknown): value is Json => value !== null && typeof value === 'object' && !Array.isArray(value)
const removedItem = (value: unknown): boolean => typeof value === 'number' && isItemRemoved(value)
const removedMonster = (value: unknown): boolean => typeof value === 'number' && isMonsterRemoved(value)
/** A pet's monster is gone when the monster or the pet kind was removed. */
const removedPetMonster = (value: unknown): boolean => typeof value === 'number' && (isMonsterRemoved(value) || isPetRemoved(value))

export type DropResult = { value: unknown; repairs: string[] }

/**
 * Takes content that was removed from the game (no client art, `art-exclusions.ts` in game-data) out of a parsed
 * save, so an old save loads: an item goes from storage, bags, equipment, cards, arrows, auto-sell, restock and rule
 * lists; a pet of a removed kind goes (its character keeps playing without one); a hair style with no art becomes
 * `FALLBACK_HAIR_STYLE`; a fight against a removed monster ends and the party looks for the next one; a boss timer
 * of a removed monster is dropped. Nothing is changed when the save holds none of it, and the input is never
 * modified. `repairs` has one line per kind of change, for the log; it is empty when nothing was touched.
 *
 * It runs on every load and the save version stays 4: a version 4 save written before the removal needs the same
 * repair as an older one. Idempotent.
 */
export function dropRemovedArt(raw: unknown): DropResult {
  if (!isObject(raw)) return { value: raw, repairs: [] }
  const save = structuredClone(raw)
  const repairs: string[] = []
  const note = (count: number, what: string): void => {
    if (count > 0) repairs.push(`${what}${count > 1 ? ` (${count})` : ''}`)
  }
  /** Takes the entries of `owner[key]` (a list) that `gone` names out of it. */
  const dropFrom = (owner: Json, key: string, gone: (entry: unknown) => boolean, what: string): void => {
    const list = owner[key]
    if (!Array.isArray(list) || !list.some(gone)) return
    const kept = list.filter((entry) => !gone(entry))
    owner[key] = kept
    note(list.length - kept.length, what)
  }
  const removedPieces = new Set<string>()
  const removedPets = new Set<string>()

  const account = save.account
  if (isObject(account)) {
    const storage = account.storage
    if (isObject(storage)) {
      if (isObject(storage.stacks)) {
        let n = 0
        for (const key of Object.keys(storage.stacks)) if (removedItem(Number(key))) (delete storage.stacks[key], n++)
        note(n, 'dropped removed items from storage')
      }
      if (isObject(storage.pieces)) {
        let pieces = 0
        let cards = 0
        for (const [id, piece] of Object.entries(storage.pieces)) {
          if (!isObject(piece)) continue
          if (removedItem(piece.itemId)) {
            delete storage.pieces[id]
            removedPieces.add(id)
            pieces++
          } else if (Array.isArray(piece.cards) && piece.cards.some(removedItem)) {
            const kept = piece.cards.filter((card) => !removedItem(card))
            cards += piece.cards.length - kept.length
            piece.cards = kept
          }
        }
        note(pieces, 'dropped removed equipment from storage')
        note(cards, 'took removed cards out of equipment')
      }
    }
    dropFrom(account, 'unlockedArrows', removedItem, 'dropped removed unlocked arrows')
    dropFrom(account, 'autoSellRules', (r) => isObject(r) && removedItem(r.itemId), 'dropped auto-sell rules of removed items')
    if (isObject(account.pets)) {
      for (const [id, pet] of Object.entries(account.pets)) {
        if (isObject(pet) && removedPetMonster(pet.mobId)) (delete account.pets[id], removedPets.add(id))
      }
      note(removedPets.size, 'dropped pets of a removed kind')
    }
    dropFrom(account, 'tameOrders', (o) => isObject(o) && removedPetMonster(o.mobId), 'dropped taming orders for a removed monster')
  }

  let hairs = 0
  let carried = 0
  let rules = 0
  let restocks = 0
  let worn = 0
  if (isObject(save.characters)) {
    for (const character of Object.values(save.characters)) {
      if (!isObject(character)) continue
      const gender = character.gender
      if (isObject(character.hair) && typeof character.hair.style === 'number' && (gender === 'Male' || gender === 'Female') && isHairStyleRemoved(character.hair.style, gender)) {
        character.hair.style = FALLBACK_HAIR_STYLE
        hairs++
      }
      if (isObject(character.equipment)) {
        for (const [slot, id] of Object.entries(character.equipment)) if (typeof id === 'string' && removedPieces.has(id)) (delete character.equipment[slot], worn++)
      }
      if (isObject(character.carried)) {
        for (const key of Object.keys(character.carried)) if (removedItem(Number(key))) (delete character.carried[key], carried++)
      }
      if (removedItem(character.ammo)) character.ammo = null
      if (Array.isArray(character.skillRules)) {
        const kept = character.skillRules.filter((r) => !(isObject(r) && isObject(r.then) && r.then.kind === 'item' && removedItem(r.then.itemId)))
        rules += character.skillRules.length - kept.length
        character.skillRules = kept
      }
      if (Array.isArray(character.restock)) {
        const kept = character.restock.filter((r) => !(isObject(r) && removedItem(r.itemId)))
        restocks += character.restock.length - kept.length
        character.restock = kept
      }
      if (typeof character.petId === 'string' && removedPets.has(character.petId)) character.petId = null
    }
  }
  note(hairs, 'gave a removed hair style the first style')
  note(worn, 'took removed equipment off characters')
  note(carried, 'dropped removed carried items')
  note(rules, 'dropped rules that use a removed item')
  note(restocks, 'dropped restock lines of removed items')

  let fights = 0
  let orders = 0
  let background = 0
  /** Counts of removed monsters and items are cleared from the background bookkeeping; rates that name any are thrown away (re-measured). */
  const dropFromBackground = (bg: Json): boolean => {
    let changed = false
    const clearMobs = (rec: unknown): void => {
      if (isObject(rec)) for (const k of Object.keys(rec)) if (removedMonster(Number(k))) (delete rec[k], (changed = true))
    }
    const clearItems = (rec: unknown): void => {
      if (!isObject(rec)) return
      for (const owner of Object.values(rec)) if (isObject(owner)) for (const k of Object.keys(owner)) if (removedItem(Number(k))) (delete owner[k], (changed = true))
    }
    clearMobs(bg.unrolledKills)
    if (isObject(bg.carry)) (clearMobs(bg.carry.kills), clearItems(bg.carry.used))
    const rates = bg.rates
    if (isObject(rates)) {
      const before = JSON.stringify([rates.killsPerHour, rates.usedPerHour])
      clearMobs(rates.killsPerHour)
      clearItems(rates.usedPerHour)
      if (JSON.stringify([rates.killsPerHour, rates.usedPerHour]) !== before) (bg.rates = null, bg.stale = true)
    }
    return changed
  }
  if (isObject(save.parties)) {
    for (const party of Object.values(save.parties)) {
      if (!isObject(party)) continue
      const encounter = party.encounter
      if (isObject(encounter) && Array.isArray(encounter.monsters) && encounter.monsters.some((m) => isObject(m) && removedMonster(m.mobId))) {
        party.encounter = null
        if (isObject(party.activity) && party.activity.kind === 'fighting') party.activity = { kind: 'fighting', nextEncounterAtMs: typeof save.clockMs === 'number' ? save.clockMs : 0 }
        fights++
      }
      if (isObject(party.background) && dropFromBackground(party.background)) background++
      if (isObject(party.bossOrder) && typeof party.bossOrder.key === 'string' && removedMonster(Number(party.bossOrder.key.split(':').at(-1)))) {
        party.bossOrder = null
        orders++
      }
    }
  }
  note(fights, 'ended fights against a removed monster')
  note(orders, 'dropped boss hunts of a removed monster')
  note(background, 'cleared removed monsters and items from party background rates')

  if (isObject(save.bosses)) {
    let n = 0
    for (const [key, timer] of Object.entries(save.bosses)) if (isObject(timer) && removedMonster(timer.mobId)) (delete save.bosses[key], n++)
    note(n, 'dropped boss timers of a removed monster')
  }

  return repairs.length === 0 ? { value: raw, repairs } : { value: save, repairs }
}
