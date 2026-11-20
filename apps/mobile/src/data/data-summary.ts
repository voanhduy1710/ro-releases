import { createNewGame } from '@ro-idle/game-core'
import { gameDataFiles } from '@ro-idle/game-data/bundle'
import { generatedAssets } from '../../assets/game/asset-index.generated.ts'
import { getGameData } from './game-data.ts'

/** The line logged at start: proof that the bundled data turned into GameData and the art index is there. */
export function dataSummary(): string {
  const data = getGameData()
  const sheets = new Set(Object.values(generatedAssets.monsters).map((m) => m.image)).size
  const blessing = data.status('Blessing') ? 'status ok' : 'status missing'
  return (
    `${gameDataFiles['mobs.json'].length} monsters, ${sheets} monster sheets, ${blessing}, ` +
    `createNewGame(1).version ${createNewGame(1).version}`
  )
}
