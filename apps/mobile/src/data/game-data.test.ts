import { createGameData, createNewGame } from '@ro-idle/game-core'
import { gameDataFiles } from '@ro-idle/game-data/bundle'
import { describe, expect, it } from 'vitest'
import { getGameData } from './game-data.ts'

describe('bundled game data', () => {
  it('holds every generated file with real content', () => {
    expect(gameDataFiles['mobs.json']).toHaveLength(1004)
    expect(gameDataFiles['statuses.json'].length).toBeGreaterThan(0)
  })

  it('turns into GameData the rules can use', () => {
    expect(createGameData(gameDataFiles).status('Blessing')).toBeDefined()
    expect(createNewGame(1).version).toBeGreaterThan(0)
  })

  it('builds the GameData once', () => {
    expect(getGameData()).toBe(getGameData())
  })
})
