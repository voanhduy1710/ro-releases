import type { GameMap, Item, Shop, Spawn, Warp } from '@ro-idle/game-data'
import { openMapCache } from './map-cache.ts'
import { importKafraWarps } from './kafra.ts'
import { importMaps, listServerMaps } from './maps.ts'
import type { NameIndex } from './names.ts'
import { readAllNpcEntries } from './npc-script.ts'
import type { Reference } from './reference.ts'
import type { Report } from './report.ts'
import { importShops } from './shops.ts'
import { importSpawns } from './spawns.ts'
import { importWarps } from './warps.ts'

export type World = {
  maps: GameMap[]
  warps: Warp[]
  spawns: Spawn[]
  shops: Shop[]
}

/** Reads every NPC script file the Pre-Renewal server loads and turns it into maps, warps, spawns and shops. */
export function importWorld(ref: Reference, report: Report, mobs: NameIndex, items: Item[]): World {
  const entries = readAllNpcEntries(ref)
  const kafra = importKafraWarps(ref, entries, report)
  report.figure('kafraEdges', kafra.length)
  const warps = [...importWarps(entries, report), ...kafra]
  const spawns = importSpawns(entries, report, mobs)
  const shops = importShops(entries, report, items)
  const referenced = [
    ...spawns.map((s) => s.map),
    ...warps.flatMap((w) => [w.fromMap, w.toMap]),
    ...shops.map((s) => s.map)
  ]
  const maps = importMaps(listServerMaps(ref), referenced, openMapCache(ref), entries, report)
  return { maps, warps, spawns, shops }
}
