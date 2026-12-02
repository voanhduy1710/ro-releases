import { townOf, type GameData } from '@ro-idle/game-core'
export function mapRegion(data: GameData, map: string): string { return townOf(data, map) ?? map.split('_')[0]! }
/** A browsing label only, from the reference map codes; it never changes access or encounters. */
export function mapKind(map: string): 'Field' | 'Dungeon' {
  return /fild|^mjolnir_|^new_/.test(map) ? 'Field' : 'Dungeon'
}
export function mapDropNames(data: GameData, map: string): string[] {
  const names = new Set<string>()
  for (const spawn of data.spawnsOn(map)) for (const drop of data.mob(spawn.mobId)?.drops ?? []) {
    const name = data.item(drop.itemId)?.name
    if (name) names.add(name)
  }
  return [...names]
}
