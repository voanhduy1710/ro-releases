import type { Character, GameData, Party } from '@ro-idle/game-core'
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
 * What a member is doing, from the party's activity and the scene. A fight reads the scene (a cast being played,
 * the monster still standing); between fights the activity says it.
 */
export function actionText(character: Character, party: Party, scene: Scene, data: GameData, nowMs: number): string {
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
      if (member?.dead === true) return 'Defeated'
      // A member who joined while the fight was on is not in it (it fights from the next one); the scene knows nothing
      // of it, so a dead one is told from the character.
      if (party.encounter !== null && !party.encounter.players.some((one) => one.id === character.id)) {
        return character.hp <= 0 ? 'Defeated' : 'Joins the next fight'
      }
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
    hp: seen?.hp ?? character.hp,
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
