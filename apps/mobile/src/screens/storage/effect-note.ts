import { gearEffects, type GameData, type MissingEffect, type UnreadBonusKind } from '@ro-idle/game-core'
import type { Amount, AttackTrigger, Effect, Item } from '@ro-idle/game-data'

/**
 * What a player is told about a card or a piece of gear whose effects are not all in this version. What is missing
 * comes from the rules (`gearEffects`); this file only puts it into words, short enough for a phone.
 */

type OneOf<K extends Effect['kind']> = Extract<Effect, { kind: K }>
/** Missing effects are told in groups: "casts" collects skills, so three casts read "casting A, B or C on attack". */
type Words = { before: string; names?: string; after?: string }
type Say = { skill(id: number): string; item(id: number): string }

const race = (one: { race?: string | undefined; class?: string | undefined }): string => {
  const name = one.race ?? one.class
  // "Boss" and "Normal" are kinds of monsters, "Demihuman" is the only race written in two words here.
  return name === undefined || name === 'All' ? 'monsters' : name === 'Demihuman' ? 'demihumans' : name === 'Boss' ? 'bosses' : name === 'Normal' ? 'normal monsters' : `${name.toLowerCase()} monsters`
}
const points = (one: { resource: 'hp' | 'sp' }): string => one.resource.toUpperCase()
const words = (before: string, names?: string, after?: string): Words => ({ before, ...(names !== undefined && { names }), ...(after !== undefined && { after }) })
/** Some missing effects are drawbacks, and the note must not make a gain of them. */
const isLoss = (amount: Amount): boolean => typeof amount === 'number' && amount < 0
/** Recovery changed by a percentage: at -100 % and below there is none. */
const recovery = (percent: Amount, resource: 'HP' | 'SP'): Words =>
  words(typeof percent === 'number' && percent <= -100 ? 'no' : isLoss(percent) ? 'slower' : 'faster', resource, 'recovery')
/** "on attack" unless the effect asks for magic only, which a sword does not set off. */
const whenAttacking = (trigger: AttackTrigger | undefined): string => (trigger !== undefined && trigger.magic && !trigger.weapon ? 'on magic' : 'on attack')

/**
 * One line for every kind no rule reads. A kind that gets a rule loses its mark in game-core, and then its line here
 * no longer compiles: the note cannot stay behind.
 */
const UNREAD: { [K in UnreadBonusKind]: (effect: OneOf<K>, say: Say) => Words } = {
  moveSpeedPercent: () => words('walking speed'),
  moveSpeedAddPercent: () => words('walking speed'),
  hpRegenPercent: (one) => recovery(one.percent, 'HP'),
  spRegenPercent: (one) => recovery(one.percent, 'SP'),
  gainOverTime: (one) => words('gaining', points(one), 'over time'),
  lossOverTime: (one) => words('losing', points(one), 'over time'),
  noRegen: (one) => words('no', points(one), 'recovery'),
  healPowerPercent: () => words('stronger healing skills'),
  healReceivedPercent: () => words('more healing received'),
  fullRecoveryOnRevive: () => words('full HP and SP when raised'),
  splashRadius: () => words('hitting all monsters around'),
  skillKnockback: (one, say) => words('pushing back with', say.skill(one.skillId)),
  meleeReflectPercent: () => words('reflecting', 'melee', 'damage'),
  rangedReflectPercent: () => words('reflecting', 'ranged', 'damage'),
  magicReflectChance: () => words('reflecting magic'),
  noKnockback: () => words('not being pushed back'),
  noFlinch: () => words('not flinching when hit'),
  seeHidden: () => words('seeing hidden monsters'),
  statusOnAttack: (one) => words('', one.status, one.trigger?.on === 'self' ? 'on yourself on attack' : 'on attack'),
  statusWhenHit: (one) => words('', one.status, one.trigger?.on === 'self' ? 'on yourself when hit' : 'when hit'),
  statusOnSkill: (one, say) => words('', one.status, `with ${say.skill(one.skillId)}`),
  comaVsRace: (one) => words('Coma on', race(one)),
  comaVsClass: (one) => words('Coma on', race(one)),
  breakEnemyWeaponChance: () => words('breaking', 'weapons', 'of monsters'),
  breakEnemyArmorChance: () => words('breaking', 'armour', 'of monsters'),
  changeMonsterChance: () => words('turning a monster into another'),
  autoCastOnAttack: (one, say) => words('casting', say.skill(one.skillId), whenAttacking(one.trigger)),
  autoCastWhenHit: (one, say) => words('casting', say.skill(one.skillId), 'when hit'),
  autoCastOnSkill: (one, say) => words('casting', say.skill(one.skillId), `with ${say.skill(one.triggerSkillId)}`),
  gainPerHit: (one) => words(isLoss(one.value) ? 'losing' : '', points(one), 'per hit'),
  drain: (one) => words('draining', points(one)),
  vanish: (one) => words('burning', points(one), 'of monsters'),
  gainOnKill: (one) => words('', points(one), 'per kill'),
  gainOnRangedKill: (one) => words('', points(one), 'per ranged kill'),
  gainOnMagicKill: (one) => words('', points(one), 'per magic kill'),
  expPercentVsRace: (one) => words('more exp from', race(one)),
  expPercentVsClass: (one) => words('more exp from', race(one)),
  dropRatePercentVsRace: (one) => words('more drops from', race(one)),
  dropRatePercentVsClass: (one) => words('more drops from', race(one)),
  extraDrop: (one, say) => words('extra drop:', say.item(one.itemId)),
  extraGroupDrop: () => words('extra drops'),
  zenyOnKill: () => words('zeny per kill')
}

/** The other effects that can be missing. */
function otherWords({ effect, at, needsSkill }: MissingEffect, say: Say): Words {
  if (at === 'putOn') return words('an effect when put on')
  if (needsSkill !== undefined) return words('the bonus for', say.skill(needsSkill))
  switch (effect.kind) {
    case 'grantSkill':
      return words('the skill', say.skill(effect.skillId))
    case 'timedBonus':
      return words(effect.on === 'hit' ? 'a short boost when hit' : effect.on === 'skill' ? 'a short boost on some skills' : 'a short boost on attack')
    case 'itemHealPercent':
      return words('better healing from some items')
    case 'skillDamagePercent':
      return words('more damage with', say.skill(effect.skillId))
    case 'castTimePercent':
      return words('faster casting of', effect.skillId === undefined ? 'skills' : say.skill(effect.skillId))
    default:
      return words('one more effect')
  }
}

const isUnread = (effect: Effect): effect is OneOf<UnreadBonusKind> => Object.hasOwn(UNREAD, effect.kind)

/** "A", "A or B", "A, B or C". */
const either = (names: readonly string[]): string => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} or ${names.at(-1)}`)

/** The missing parts in words, each said once. */
export function missingParts(item: Item, data: GameData): string[] {
  const say: Say = { skill: (id) => data.skill(id)?.name ?? 'a skill', item: (id) => data.item(id)?.name ?? 'an item' }
  const { missing, untranslated } = gearEffects(item)
  const groups = new Map<string, { words: Words; names: string[] }>()
  for (const one of missing) {
    const { at, effect } = one
    // Written beside "Demihuman" and "Brute" for other players, and there are none here.
    if ('race' in effect && (effect.race === 'Player' || effect.race === 'Doram')) continue
    const part = at === 'worn' && isUnread(effect) ? (UNREAD[effect.kind] as (one: Effect, say: Say) => Words)(effect, say) : otherWords(one, say)
    const key = `${part.before}|${part.after ?? ''}`
    const group = groups.get(key) ?? { words: part, names: [] }
    if (part.names !== undefined && !group.names.includes(part.names)) group.names.push(part.names)
    groups.set(key, group)
  }
  const parts = [...groups.values()].map(({ words: { before, after }, names }) => [before, either(names), after ?? ''].filter((text) => text !== '').join(' '))
  if (untranslated) parts.push('one more effect')
  return parts
}

/** What the note says about one item; null when there is nothing to say. */
export type EffectNote = { state: 'none' | 'part'; text: string }

/** How many missing parts a line in a list names; the item window and the question name them all. */
export const PARTS_IN_A_LIST = 2

/**
 * The note for one card, piece of gear or ammunition: nothing of it works, or which part does not. Weapons and armour
 * keep their attack and defence, so there it is the effects that do not work. `most` shortens it for a list.
 */
export function effectNote(item: Item | undefined, data: GameData, most = Infinity): EffectNote | null {
  if (item === undefined) return null
  const { state } = gearEffects(item)
  if (state === 'none') return { state, text: item.type === 'Card' ? 'Nothing this card does works in this version.' : 'Its special effects do not work in this version.' }
  if (state !== 'part') return null
  const parts = missingParts(item, data)
  // "and 1 more" is as long as most parts, so one part over the limit is named.
  const named = parts.length > most + 1 ? [...parts.slice(0, most), `and ${parts.length - most} more`] : parts
  return { state, text: `Not in this version: ${named.join('; ')}.` }
}

/** The notes of a piece: its own, and one for every card in it (the same card twice is told once), each with the card's name. */
export function pieceNotes(itemId: number, cards: readonly number[], data: GameData, most = Infinity): string[] {
  const own = effectNote(data.item(itemId), data, most)
  const notes = own === null ? [] : [own.text]
  for (const cardId of new Set(cards)) {
    const card = data.item(cardId)
    const note = effectNote(card, data, most)
    if (card !== undefined && note !== null) notes.push(note.state === 'none' ? `${card.name}: nothing it does works in this version.` : `${card.name}, ${lowerFirst(note.text)}`)
  }
  return notes
}

const lowerFirst = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1)
