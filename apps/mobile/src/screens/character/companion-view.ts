import {
  PET_INTIMACY_LOYAL,
  gradeRule,
  hasSkillHandler,
  learnableHomunculusSkills,
  skippedSkills,
  mercenaryRow,
  priceToBuy,
  tameChance,
  type Character,
  type GameData,
  type GameState,
  type Homunculus,
  type MercenaryLoyalty,
  type MercenaryType,
  type Pet,
  type UpkeepStopReason
} from '@ro-idle/game-core'

/**
 * What the Pet, Homunculus and Mercenary windows show, from the engine's state and lookups. The windows send
 * commands; whether one is allowed is the engine's call, and its refusal is shown in its own words.
 */

/** Why a companion's upkeep stopped, as a sentence. */
export function stopText(reason: UpkeepStopReason | null): string | null {
  switch (reason) {
    case null:
      return null
    case 'noFood':
      return 'Upkeep stopped: no food in the storage.'
    case 'noZeny':
      return 'Upkeep stopped: the purse cannot pay the fee.'
    case 'baseLevelTooLow':
      return 'Upkeep stopped: base level too low for this grade.'
    case 'loyaltyTooLow':
      return 'Upkeep stopped: loyalty with the guild too low for this grade.'
  }
}

export const itemName = (data: GameData, id: number): string => data.item(id)?.name ?? `item ${id}`
export const owned = (state: GameState, id: number): number => state.account.storage.stacks[id] ?? 0

/** "Unripe Apple ×3 in storage" plus, when no shop sells it, where it comes from. */
export function foodText(state: GameState, data: GameData, foodItemId: number | null): string {
  if (foodItemId === null) return 'Eats nothing.'
  const base = `${itemName(data, foodItemId)} ×${owned(state, foodItemId).toLocaleString('en-US')} in storage`
  return priceToBuy(state, data, foodItemId) === undefined ? `${base} · no shop sells it: it only drops from monsters` : `${base} · fed by itself`
}

/** The account's pets, by id. */
export function petsOf(state: GameState): Pet[] {
  return Object.values(state.account.pets ?? {}).sort((a, b) => Number(a.id.slice(3)) - Number(b.id.slice(3)) || a.id.localeCompare(b.id))
}

/** The character a pet is out with, or null when it rests in its egg. */
export function petOwner(state: GameState, petId: string): Character | null {
  return Object.values(state.characters).find((character) => character.petId === petId) ?? null
}

/** "640 / 1,000 (loyal from 910)" or "950 / 1,000 · loyal". */
export function intimacyText(intimacy: number): string {
  return intimacy >= PET_INTIMACY_LOYAL ? `${intimacy} / 1,000 · loyal` : `${intimacy} / 1,000 (loyal from ${PET_INTIMACY_LOYAL})`
}

const tameable = new WeakMap<GameData, readonly number[]>()

/** Monster ids that can be tamed with an item and appear on some map (taming happens in fights), sorted by name. */
export function tameableMobs(data: GameData): readonly number[] {
  const known = tameable.get(data)
  if (known !== undefined) return known
  const found = new Set<number>()
  for (const map of data.maps()) {
    for (const spawn of data.spawnsOn(map.name)) {
      const row = data.pet(spawn.mobId)
      if (row !== undefined && row.tameItemId !== null) found.add(spawn.mobId)
    }
  }
  const list = [...found].sort((a, b) => (data.mob(a)?.name ?? '').localeCompare(data.mob(b)?.name ?? '') || a - b)
  tameable.set(data, list)
  return list
}

/** A monster the storage holds the taming item of, ready for `orderTame`. */
export interface TameChoice {
  mobId: number
  name: string
  itemName: string
  amount: number
  /** Chance at full HP, "20%". */
  chanceText: string
}

/** The tameable monsters whose taming item is in the storage and that have no order yet. */
export function tameChoices(state: GameState, data: GameData): TameChoice[] {
  const ordered = new Set((state.account.tameOrders ?? []).map((order) => order.mobId))
  const out: TameChoice[] = []
  for (const mobId of tameableMobs(data)) {
    const row = data.pet(mobId)
    if (row === undefined || row.tameItemId === null || ordered.has(mobId)) continue
    const amount = owned(state, row.tameItemId)
    if (amount <= 0) continue
    out.push({
      mobId,
      name: data.mob(mobId)?.name ?? `monster ${mobId}`,
      itemName: itemName(data, row.tameItemId),
      amount,
      chanceText: `${tameChance(row.captureRate, 100) / 100}% at full HP, more when hurt`
    })
  }
  return out
}

/** What a grade asks and what it hires, for the hire picker (`gradeRule`, `mercenaryRow`). */
export function gradeText(data: GameData, type: MercenaryType, grade: number): { hires: string; needs: string } {
  const rule = gradeRule(grade)
  const row = mercenaryRow(data, type, grade)
  const parts = [`base level ${rule.baseLevel}`, rule.zeny > 0 ? `${rule.zeny.toLocaleString('en-US')} zeny` : 'no zeny']
  if (rule.loyalty > 0) parts.push(`${rule.loyalty} loyalty${rule.loyaltyCost > 0 ? ` (uses ${rule.loyaltyCost})` : ''}`)
  return { hires: row === undefined ? `Grade ${grade} ${type}` : `${row.name}, level ${row.level}`, needs: `Needs ${parts.join(' · ')}` }
}

/** "Archer 12 · Lancer 0 · Swordman 3". */
export function loyaltyText(loyalty: MercenaryLoyalty | undefined): string {
  const of = (type: MercenaryType) => loyalty?.[type] ?? 0
  return `Archer ${of('Archer')} · Lancer ${of('Lancer')} · Swordman ${of('Swordman')}`
}

/** Homunculus stats are kept in tenths (170 = STR 17). */
export function homunculusStatsText(stats: Record<string, number>): string {
  return (['str', 'agi', 'vit', 'int', 'dex', 'luk'] as const).map((stat) => `${stat.toUpperCase()} ${Math.floor((stats[stat] ?? 0) / 10)}`).join(' · ')
}

/** Homunculus intimacy is kept times 100 (2100 = 21.00). */
export function homunculusIntimacyText(intimacy: number): string {
  return (intimacy / 100).toFixed(2)
}

/** One skill of the homunculus's tree as the Homunculus window lists it. */
export type HomunculusSkillLine = {
  skillId: number
  aegisName: string
  name: string
  passive: boolean
  level: number
  maxLevel: number
  /** One more level can be learned now with a skill point. */
  canLearn: boolean
  /** What stands in the way, or what the skill does not do in this version; null for nothing to say. */
  note: string | null
}

/** The homunculus's skill tree, in the data's order, with what blocks each skill (engine: `learnableHomunculusSkills`). */
export function homunculusSkillLines(h: Homunculus, data: GameData): HomunculusSkillLine[] {
  return learnableHomunculusSkills(h, data).map((row) => {
    const skill = data.skill(row.skillId)
    const aegisName = skill?.aegisName ?? ''
    const skipped = skippedSkills[aegisName]
    let note: string | null = null
    if (skipped !== undefined) note = `Not used in fights: ${skipped.reason}`
    else if (row.problem === 'needsEvolution') note = 'Needs the homunculus evolved'
    else if (row.problem === 'intimacyTooLow') note = `Needs intimacy ${row.entry.minIntimacy.toFixed(2)}`
    else if (row.problem === 'levelTooLow') note = `Needs homunculus level ${row.entry.minLevel}`
    else if (row.problem === 'prerequisite') {
      note = `Needs ${row.entry.requires
        .filter((need) => (h.skills[need.skillId] ?? 0) < need.level)
        .map((need) => `${data.skill(need.skillId)?.name ?? `skill ${need.skillId}`} ${need.level}`)
        .join(', ')}`
    }
    // Owner decision 2026-11-25: no learning while it is dead (the engine refuses too, homunculus-skills.ts).
    const dead = !h.alive && row.problem === null && row.level < row.maxLevel
    if (dead && note === null) note = 'Cannot learn while dead'
    return {
      skillId: row.skillId,
      aegisName,
      name: skill?.name ?? `Skill ${row.skillId}`,
      passive: skill?.targetType === 'Passive',
      level: row.level,
      maxLevel: row.maxLevel,
      canLearn: row.problem === null && h.alive,
      note
    }
  })
}

/** One skill of a mercenary as the Mercenary window lists it (read only: a mercenary knows its skills at one level). */
export type MercenarySkillLine = {
  skillId: number
  aegisName: string
  name: string
  level: number
  /** What the skill does not do in this version; null when it is used in fights. */
  note: string | null
}

/** The skills of a mercenary's data row, in the row's order, at the row's level (mercenary_db.yml). */
export function mercenarySkillLines(data: GameData, mercId: number): MercenarySkillLine[] {
  return (data.mercenary(mercId)?.skills ?? []).map((entry) => {
    const skill = data.skill(entry.skillId)
    const aegisName = skill?.aegisName ?? ''
    const skipped = skippedSkills[aegisName]
    const note = skipped !== undefined ? `Not used in fights: ${skipped.reason}` : hasSkillHandler(entry.skillId) ? null : 'Not in this version.'
    // The data names mercenary skills with underscores (`Double_Strafe`, skills.json).
    return { skillId: entry.skillId, aegisName, name: (skill?.name ?? `Skill ${entry.skillId}`).replaceAll('_', ' '), level: entry.maxLevel, note }
  })
}

/** "Double Strafe 2 · Auto Berserk 1", for the hire picker. */
export function mercenarySkillsText(data: GameData, mercId: number): string {
  return mercenarySkillLines(data, mercId)
    .map((line) => `${line.name} ${line.level}`)
    .join(' · ')
}
