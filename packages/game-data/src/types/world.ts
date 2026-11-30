/** One map of the game world. */
export type GameMap = {
  /** Internal map name, for example `prt_fild08`. */
  name: string
  /** Size in cells; null when the map cache has no entry for this map. */
  width: number | null
  height: number | null
  /** Number of cells a character can stand on; null when the map cache has no entry for this map. */
  walkableCells: number | null
  /** Map flags set in the reference, lower case: `town`, `nosave`, `noteleport`, `pvp` and so on. */
  flags: string[]
}

/** A one-way connection between two maps. */
export type Warp = {
  fromMap: string
  fromX: number
  fromY: number
  toMap: string
  toX: number
  toY: number
  /**
   * `portal`: a warp point anyone can walk into.
   * `npc`: an NPC on `fromMap` whose script warps the player; it may ask for zeny, items or quest progress first.
   * `kafra`: a Kafra teleport from a town to another map; it costs `price` zeny for each traveller.
   */
  via: 'portal' | 'npc' | 'kafra'
  /** Zeny per traveller; set on `kafra` connections only. */
  price?: number
}

/** A group of monsters that lives on a map and comes back after being killed. */
export type Spawn = {
  map: string
  mobId: number
  /** How many of them the map holds. */
  count: number
  /** Centre of the spawn area; 0,0 means anywhere on the map. */
  x: number
  y: number
  /** Half-width and half-height of the spawn area in cells; 0 with x,y set means that exact cell. */
  spanX: number
  spanY: number
  /** Milliseconds from death to respawn. 0 means the server minimum (one second). */
  respawnMs: number
  /** Up to this many extra milliseconds, picked at random, are added to `respawnMs`. */
  respawnVarianceMs: number
  /** Spawned as a boss (shows on the boss tracker); MVPs and mini-bosses with long timers. */
  boss: boolean
  /** Level used instead of the monster's own, when the spawn sets one. */
  level: number | null
}

export type ShopItem = {
  itemId: number
  /** Price in zeny before the Discount skill. */
  price: number
}

/** An NPC shop that sells for zeny. */
export type Shop = {
  /** NPC discount flag; absent in older generated data means the ordinary shop default (yes). */
  discount?: boolean
  /** Unique NPC name in the reference. */
  id: string
  /** Name shown to the player. */
  name: string
  map: string
  x: number
  y: number
  items: ShopItem[]
}
