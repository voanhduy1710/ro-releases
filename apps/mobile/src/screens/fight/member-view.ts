import type { Character, CharacterId, GameData, Party } from '@ro-idle/game-core'
import type { Scene } from './scene-model.ts'

/** One party member as the status row shows it. */
export interface MemberView {
  id: string
  name: string
  /** `Swordman Lv 28`. */
  jobText: string
  hp: number
  sp: number
  maxHp: number
  maxSp: number
  /** What it is doing, in a few words. */
  action: string
  baseExp: number
  /** Exp for the next base level; 0 at the highest level. */
  baseExpNeeded: number
}

/** The job as the player reads it: `Lord_Knight` is "Lord Knight". */
export function jobName(character: Character, data: GameData): string {
  return data.job(character.job)?.displayName ?? character.job.replaceAll('_', ' ')
}

/**
 * Whether a member is down: the one answer for the picture, the bar and the text, from the game's own state. The scene
 * cannot say it: it only knows the falls whose event it saw, not one from the time away or before a party was watched,
 * and a fallen member stays down from one fight to the next. While a fight runs its HP is in the fight; a member who
 * is not in it, and everyone between fights, goes by the character. A party that walks to town is shown on its feet, there
 * too until the town has healed it.
 */
export function isDown(character: Pick<Character, 'id' | 'hp'>, party: Party): boolean {
  if (party.activity.kind === 'travelling' || party.activity.kind === 'restocking') return false
  const fighter = party.encounter?.players.find((one) => one.id === character.id)
  return (fighter?.hp ?? character.hp) <= 0
}

/** The ids of a party's members who are down, joined by commas: one text, so a component is made again only when it changes. */
export function downMembers(party: Party, characters: Readonly<Record<CharacterId, Pick<Character, 'id' | 'hp'>>>): string {
  return party.members.filter((id) => characters[id] !== undefined && isDown({ id, hp: characters[id].hp }, party)).join(',')
}

/** The HP to show: none for a member who is down; else what the scene last saw, unless that is its fall. */
export function shownHp(character: Pick<Character, 'hp'>, seenHp: number | null | undefined, down: boolean): number {
  return down ? 0 : seenHp != null && seenHp > 0 ? seenHp : character.hp
}

/**
 * What a member is doing, from the party's activity and the scene. A fight reads the scene (a cast being played,
 * the monster still standing); between fights the activity says it.
 */
export function actionText(character: Character, party: Party, scene: Scene, data: GameData, nowMs: number): string {
  if (isDown(character, party)) return 'Defeated'
  const member = scene.members[character.id]
  switch (party.activity.kind) {
    case 'idle':
      return 'Waiting'
    case 'travelling':
      return 'Travelling'
    case 'restocking':
      return 'Shopping in town'
    case 'held':
      return 'Waiting in town'
    case 'resting':
      return 'Resting'
    case 'fighting': {
      // A member who joined while the fight was on is not in it: it fights from the next one.
      if (party.encounter !== null && !party.encounter.players.some((one) => one.id === character.id)) return 'Joins the next fight'
      if (member?.pose?.group === 'cast' && member.pose.untilMs > nowMs) {
        const skill = member.skillId === null ? undefined : data.skill(member.skillId)
        return `Casting ${skill?.name ?? 'a skill'}`
      }
      const living = scene.monsters.filter((one) => one.removeAtMs === null)
      const target = living.find((one) => one.id === member?.targetId) ?? living[0]
      if (target === undefined) return 'Looking for monsters'
      return `Attacking ${data.mob(target.mobId)?.name ?? 'a monster'}`
    }
  }
}

/** The numbers and words of one status row. `maxima` are the character's worked-out maximum HP and SP. */
export function memberView(
  character: Character,
  maxima: { maxHp: number; maxSp: number },
  party: Party,
  scene: Scene,
  data: GameData,
  nowMs: number
): MemberView {
  const seen = scene.members[character.id]
  const table = data.expTable(character.job, 'base')
  return {
    id: character.id,
    name: character.name,
    jobText: `${jobName(character, data)} Lv ${character.baseLevel}`,
    hp: shownHp(character, seen?.hp, isDown(character, party)),
    sp: seen?.sp ?? character.sp,
    maxHp: maxima.maxHp,
    maxSp: maxima.maxSp,
    action: actionText(character, party, scene, data, nowMs),
    baseExp: character.baseExp,
    baseExpNeeded: table?.exp[character.baseLevel - 1] ?? 0
  }
}

/** The numbers beside the base exp bar: `540 / 1,420 · 38%` (percent rounded down); `MAX` when nothing is left to earn. */
export function expBarText(current: number, next: number): string {
  if (!(next > 0)) return 'MAX'
  const percent = Math.floor((Math.max(0, current) / next) * 100)
  return `${current.toLocaleString('en-US')} / ${next.toLocaleString('en-US')} · ${percent}%`
}

/** Just the percent, for the compact grid. */
export function expPercentText(current: number, next: number): string {
  if (!(next > 0)) return 'MAX'
  return `${Math.floor((Math.max(0, current) / next) * 100)}%`
}
