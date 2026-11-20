import { generatedAssets } from '../../../assets/game/asset-index.generated.ts'

/** What the sprite test screen can pick from: everything the copy script bundled. */
export const monsterNames: string[] = Object.keys(generatedAssets.monsters).sort()

/** Job keys that have a body sheet for either gender, e.g. `Swordman`. */
export const jobNames: string[] = [...new Set(Object.keys(generatedAssets.bodies).map((key) => key.replace(/_[mf]$/, '')))].sort()

/** Head style numbers that have a sheet for either gender. */
export const headStyles: number[] = [...new Set(Object.keys(generatedAssets.heads).map((key) => Number(key.replace(/_[mf]$/, ''))))].sort(
  (a, b) => a - b
)

/** A monster the client has no sprite for (it is a 3D model there): the test case for the placeholder. */
export const MISSING_MONSTER = 'EMPELIUM'
