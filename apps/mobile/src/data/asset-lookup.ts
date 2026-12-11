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

/**
 * A sheet's dyes (stage 6 Task 8): the palette-slot mask beside the sheet and a strip of client palettes, row n for
 * dye n, both Metro asset ids, and which dyes the strip holds.
 */
export interface GeneratedDyes {
  indices: number
  palette: number
  colors: number[]
}

/** The shape of `assets/game/asset-index.generated.ts`, written by `scripts/copy-game-assets.mjs`. */
export interface GeneratedAssets {
  /** By AegisName. */
  monsters: Record<string, GeneratedSheet>
  /** By `<Job>_<m|f>`, e.g. `Swordman_m`. */
  bodies: Record<string, GeneratedSheet>
  /** By `<style>_<m|f>`, e.g. `31_f`. */
  heads: Record<string, GeneratedSheet>
  /** Clothes dyes by the body's key; missing for a body with no dyes (and in asset sets made before stage 6). */
  bodyDyes?: Record<string, GeneratedDyes>
  /** Hair dyes by the head's key. */
  headDyes?: Record<string, GeneratedDyes>
  /** Metro asset id of the 24×24 icon, by item id. */
  items: Record<string, number>
  /** UI kit pieces by name (`sysbox_lu`, `btn_out_mid`, `gauge_hp_left` …), with their pixel size. */
  ui: Record<string, UiPiece>
  /** Metro asset id of the 24×24 skill icon, by AegisName. */
  skillIcons: Record<string, number>
  /** Display name by internal map name (empty until `pnpm assets:extract tables` has been run). */
  mapNames: Record<string, string>
  /** The fight backdrop (480 × 336 JPEG of the map's ground) by map, as a function giving its Metro asset id. */
  backgrounds?: Record<string, () => number>
  minimaps?: Record<string, () => number>
  /** The client's English skill description lines by AegisName (`pnpm assets:extract tables`; empty until then). */
  skillDescriptions?: Record<string, string[]>
  /**
   * The client's background music (`pnpm assets:extract music`): each track as a function giving its Metro asset
   * id, the track of each map, and the login screen's track. Missing when the music was not extracted.
   */
  music?: GeneratedMusic
  /**
   * The client's sound cues (`pnpm assets:extract sounds`, Task 8.3): each bundled cue as a function giving its
   * Metro asset id. Missing when the sounds were not extracted; a cue whose file is missing is left out.
   */
  sounds?: GeneratedSounds
}

/** The four sound cues; the client wav behind each is in tools/asset-extract/src/sounds.ts. */
export type CueName = 'levelUp' | 'cardDrop' | 'wipe' | 'jobDone'

export interface GeneratedSounds {
  cues: Partial<Record<CueName, () => number>>
}

export interface GeneratedMusic {
  login: string | null
  maps: Record<string, string>
  tracks: Record<string, () => number>
}

/** A sheet as the renderer uses it: `image` goes to the image loader, `json` says where each frame is. */
export interface SheetRef {
  image: number
  readonly json: SheetJson
  /** Draw the sheet in a client dye: its palette-slot mask, the palette strip, and the strip's row. */
  dye?: { indices: number; palette: number; row: number }
}

export type Gender = 'Male' | 'Female'

export interface AssetIndex {
  monsterSheet(aegisName: string): SheetRef | null
  /** The body, in clothes dye `color` when it has art for it, else in its own colours. */
  bodySheet(job: string, gender: Gender, color?: number): SheetRef | null
  /** The head, in hair dye `color` when it has art for it, else in its own colours. */
  headSheet(style: number, gender: Gender, color?: number): SheetRef | null
  /** The clothes dyes a body has art for, 0 (its own colours) first. */
  bodyColors(job: string, gender: Gender): number[]
  /** The hair dyes a head has art for, 0 first. */
  hairColors(style: number, gender: Gender): number[]
  itemIcon(itemId: number): number | null
  uiPiece(name: string): UiPiece | null
  skillIcon(aegisName: string): number | null
  mapDisplayName(map: string): string
  /** The fight backdrop of a map, or null: the scene then shows its plain colour. */
  background(map: string): number | null
  minimap(map: string): number | null
  /** The client's description of a skill, line by line; empty when the client table has none. */
  skillDescription(aegisName: string): readonly string[]
  /** The track a map plays (the client's mp3NameTable), or null when it has none or it was not bundled. */
  mapMusic(map: string): string | null
  /** The login / character creation screen's track, or null. */
  loginMusic(): string | null
  /** The bundled file of a track, or null. */
  musicSource(track: string): number | null
  /** The bundled file of a sound cue, or null: that cue then plays nothing. */
  soundSource(cue: CueName): number | null
}

const genderLetter = (gender: Gender): 'm' | 'f' => (gender === 'Male' ? 'm' : 'f')

/** Own-property lookup, so a name like `constructor` is a miss and not an inherited function. */
function find<T>(table: Record<string, T>, key: string): T | null {
  return Object.hasOwn(table, key) ? (table[key] ?? null) : null
}

/** Hands out a sheet whose JSON is read on first use, then kept; dyed when the dye exists (Review Focus 5: else plain). */
function toRef(entry: GeneratedSheet | null, dyes: GeneratedDyes | null = null, color = 0): SheetRef | null {
  if (entry === null) return null
  let json: SheetJson | undefined
  const ref: SheetRef = {
    image: entry.image,
    get json() {
      json ??= entry.json()
      return json
    }
  }
  if (dyes !== null && color > 0 && dyes.colors.includes(color)) ref.dye = { indices: dyes.indices, palette: dyes.palette, row: color }
  return ref
}

const colorsOf = (dyes: GeneratedDyes | null): number[] => [0, ...(dyes?.colors ?? [])]

/**
 * A dyed copy of a sheet's pixels (RGBA, unpremultiplied). Where the mask has alpha, its red value is the pixel's
 * slot in the sprite's palette and the pixel takes that slot's colour from `palette` (256 RGBA entries, the strip's
 * row); its own alpha is kept. Pixels without a slot (true-colour frames, padding) stay as they are. A palette row
 * with alpha 0 is a dye the strip lacks: the sheet stays in its own colours.
 */
export function dyePixels(base: Uint8Array, mask: Uint8Array, palette: Uint8Array): Uint8Array {
  const out = Uint8Array.from(base)
  let present = false
  for (let at = 3; at < palette.length && !present; at += 4) present = palette[at] !== 0
  if (!present) return out
  for (let at = 0; at + 3 < out.length && at + 3 < mask.length; at += 4) {
    if (mask[at + 3] === 0 || base[at + 3] === 0) continue
    const slot = (mask[at] ?? 0) * 4
    out[at] = palette[slot] ?? 0
    out[at + 1] = palette[slot + 1] ?? 0
    out[at + 2] = palette[slot + 2] ?? 0
  }
  return out
}

/** Lookups over the generated table. Anything the client had no art for answers null, never throws. */
export function createAssetIndex(assets: GeneratedAssets): AssetIndex {
  return {
    monsterSheet: (aegisName) => toRef(find(assets.monsters, aegisName)),
    bodySheet: (job, gender, color = 0) => {
      const key = `${job}_${genderLetter(gender)}`
      return toRef(find(assets.bodies, key), find(assets.bodyDyes ?? {}, key), color)
    },
    headSheet: (style, gender, color = 0) => {
      const key = `${style}_${genderLetter(gender)}`
      return toRef(find(assets.heads, key), find(assets.headDyes ?? {}, key), color)
    },
    bodyColors: (job, gender) => colorsOf(find(assets.bodyDyes ?? {}, `${job}_${genderLetter(gender)}`)),
    hairColors: (style, gender) => colorsOf(find(assets.headDyes ?? {}, `${style}_${genderLetter(gender)}`)),
    itemIcon: (itemId) => find(assets.items, String(itemId)),
    uiPiece: (name) => find(assets.ui, name),
    skillIcon: (aegisName) => find(assets.skillIcons, aegisName),
    mapDisplayName: (map) => find(assets.mapNames, map) ?? readableMapName(map) ?? map,
    background: (map) => find(assets.backgrounds ?? {}, map)?.() ?? null,
    minimap: (map) => find(assets.minimaps ?? {}, map)?.() ?? null,
    skillDescription: (aegisName) => find(assets.skillDescriptions ?? {}, aegisName) ?? [],
    mapMusic: (map) => {
      const track = find(assets.music?.maps ?? {}, map)
      return track !== null && find(assets.music?.tracks ?? {}, track) !== null ? track : null
    },
    loginMusic: () => {
      const track = assets.music?.login ?? null
      return track !== null && find(assets.music?.tracks ?? {}, track) !== null ? track : null
    },
    musicSource: (track) => find(assets.music?.tracks ?? {}, track)?.() ?? null,
    soundSource: (cue) => find<() => number>(assets.sounds?.cues ?? {}, cue)?.() ?? null
  }
}
