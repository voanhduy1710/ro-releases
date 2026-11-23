import type { SheetJson } from '@ro-idle/game-data'
import { readableMapName } from './map-name-table.ts'

/** What the generated index holds for one sprite sheet: the PNG's Metro asset id, and the JSON loaded on demand. */
export interface GeneratedSheet {
  image: number
  json: () => SheetJson
}

/** One piece of window art: the Metro asset id and the picture's size in its own pixels. */
export interface UiPiece {
  source: number
  width: number
  height: number
}

/** The shape of `assets/game/asset-index.generated.ts`, written by `scripts/copy-game-assets.mjs`. */
export interface GeneratedAssets {
  /** By AegisName. */
  monsters: Record<string, GeneratedSheet>
  /** By `<Job>_<m|f>`, e.g. `Swordman_m`. */
  bodies: Record<string, GeneratedSheet>
  /** By `<style>_<m|f>`, e.g. `31_f`. */
  heads: Record<string, GeneratedSheet>
  /** Metro asset id of the 24×24 icon, by item id. */
  items: Record<string, number>
  /** UI kit pieces by name (`sysbox_lu`, `btn_out_mid`, `gauge_hp_left` …), with their pixel size. */
  ui: Record<string, UiPiece>
  /** Metro asset id of the 24×24 skill icon, by AegisName. */
  skillIcons: Record<string, number>
  /** Display name by internal map name (empty until `pnpm assets:extract tables` has been run). */
  mapNames: Record<string, string>
}

/** A sheet as the renderer uses it: `image` goes to the image loader, `json` says where each frame is. */
export interface SheetRef {
  image: number
  readonly json: SheetJson
}

export type Gender = 'Male' | 'Female'

export interface AssetIndex {
  monsterSheet(aegisName: string): SheetRef | null
  bodySheet(job: string, gender: Gender): SheetRef | null
  headSheet(style: number, gender: Gender): SheetRef | null
  itemIcon(itemId: number): number | null
  uiPiece(name: string): UiPiece | null
  skillIcon(aegisName: string): number | null
  mapDisplayName(map: string): string
}

const genderLetter = (gender: Gender): 'm' | 'f' => (gender === 'Male' ? 'm' : 'f')

/** Own-property lookup, so a name like `constructor` is a miss and not an inherited function. */
function find<T>(table: Record<string, T>, key: string): T | null {
  return Object.hasOwn(table, key) ? (table[key] ?? null) : null
}

/** Hands out a sheet whose JSON is read on first use, then kept. */
function toRef(entry: GeneratedSheet | null): SheetRef | null {
  if (entry === null) return null
  let json: SheetJson | undefined
  return {
    image: entry.image,
    get json() {
      json ??= entry.json()
      return json
    }
  }
}

/** Lookups over the generated table. Anything the client had no art for answers null, never throws. */
export function createAssetIndex(assets: GeneratedAssets): AssetIndex {
  return {
    monsterSheet: (aegisName) => toRef(find(assets.monsters, aegisName)),
    bodySheet: (job, gender) => toRef(find(assets.bodies, `${job}_${genderLetter(gender)}`)),
    headSheet: (style, gender) => toRef(find(assets.heads, `${style}_${genderLetter(gender)}`)),
    itemIcon: (itemId) => find(assets.items, String(itemId)),
    uiPiece: (name) => find(assets.ui, name),
    skillIcon: (aegisName) => find(assets.skillIcons, aegisName),
    mapDisplayName: (map) => find(assets.mapNames, map) ?? readableMapName(map) ?? map
  }
}
