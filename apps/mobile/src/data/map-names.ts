import { assetIndex } from './asset-index.ts'

/** A map's readable name: the client's own table when extracted, else the hand-written table, else the internal name. */
export function mapDisplayName(code: string): string {
  const name = assetIndex.mapDisplayName(code)
  return name === code ? code : `${name} (${code})`
}
