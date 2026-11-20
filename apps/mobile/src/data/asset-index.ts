import { generatedAssets } from '../../assets/game/asset-index.generated.ts'
import { createAssetIndex } from './asset-lookup.ts'

/** The app's art lookups over what the copy script bundled. Needs `pnpm --filter @ro-idle/mobile assets:copy` first. */
export const assetIndex = createAssetIndex(generatedAssets)
