import { townOf, type GameData } from '@ro-idle/game-core'
import { readableMapName } from '../../data/map-name-table.ts'
export function mapRegion(data: GameData, map: string): string { return townOf(data, map) ?? map.split('_')[0]! }
/** Display only: fallback prefixes are areas, not town map ids.
 * rAthena npc/guild/agit_main.txt:324 (Al De Baran), npc/pre-re/mobs/dungeons/gld_dunSE.txt:15,24
 * (Arunafeltz/Schwarzwald), gld_dun.txt:2; npc/cities/izlude.txt:45 (Byalan Island),
 * npc/pre-re/mobs/dungeons/juperos.txt:2, tur_dun.txt:2; npc/re/mobs/academy.txt:99 (Training Grounds).
 * Quest/PvP labels follow map-name-table.ts; sec_in02 is the arena control map (npc/warps/other/arena.txt:66).
 */
const areaNames: Readonly<Record<string, string>> = {
  alde: 'Al De Baran', arug: 'Arunafeltz', schg: 'Schwarzwald', gld: 'Guild Dungeons',
  iz: 'Byalan Island', jupe: 'Juperos', tur: 'Turtle Island', new: 'Novice Training Grounds',
  pvp: 'PvP Arena', que: 'Quest Rooms', sec: 'Arena'
}
export function mapRegionName(region: string): string { return areaNames[region] ?? readableMapName(region) ?? 'Other areas' }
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
