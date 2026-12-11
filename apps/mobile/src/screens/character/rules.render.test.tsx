// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SKILL, type Character, type Command, type SkillRule } from '@ro-idle/game-core'
import type { StoreApi } from 'zustand/vanilla'
import type { GameStore } from '../../store/game-store.ts'

const runtime = vi.hoisted(() => ({ store: null as StoreApi<GameStore> | null, commands: [] as Command[], refuse: null as Command['kind'] | null }))
vi.mock('../../store/use-game.ts', async () => {
  const { useStore } = await import('zustand')
  const useGame = <T,>(selector: (store: GameStore) => T): T => useStore(runtime.store!, selector)
  return {
    gameStore: { getState: () => runtime.store!.getState() },
    useGame,
    useCharacter: (id: string) => useGame((store) => store.state.characters[id]),
    useParty: (id: string) => useGame((store) => store.state.parties[id]),
    dispatch: (command: Command) => {
      runtime.commands.push(command)
      if (runtime.refuse === command.kind) return { kind: 'invalidInput', field: 'test', message: 'Refused for the test.' }
      return runtime.store!.getState().dispatch(command)
    }
  }
})
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }))
vi.mock('../../ui/preferences.ts', () => ({ useVisualPreferences: () => ({ reduceAnimations: true, damageNumbers: true }) }))
vi.mock('../../data/asset-index.ts', () => ({
  assetIndex: {
    bodySheet: () => null, headSheet: () => null, bodyColors: () => [0, 1, 2], hairColors: () => [0, 1], monsterSheet: () => null, itemIcon: () => null, skillIcon: () => null,
    uiPiece: (name: string) => ({ source: { uri: `https://assets.invalid/${name}.png` }, width: 4, height: 4 }), background: () => null, mapDisplayName: (map: string) => map
  }
}))
vi.mock('../../render/SpriteCanvas.tsx', () => ({ SpriteCanvas: () => null, spriteNowMs: () => 0 }))
// The switcher's roster sheet links to character creation.
vi.mock('expo-router', () => ({ useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {}, canGoBack: () => false }) }))
vi.mock('../../ui/art.tsx', async () => ({ ...(await vi.importActual('../../ui/art.tsx')), useBoxSize: () => ({ size: { width: 200, height: 20 }, onLayout: () => {} }) }))

import { getGameData } from '../../data/game-data.ts'
import { createGameStore } from '../../store/game-store.ts'
import { CharacterScreen } from './CharacterScreen.tsx'

const data = getGameData()
const store = () => runtime.store!.getState()
const give = (command: Command) => expect(store().dispatch(command)).toBeNull()
const rules = (id = 'c1') => store().state.characters[id]!.skillRules
const BLESSING = 34
const INCREASE_AGI = 29
const RESURRECTION = 54

const MIRA_RULES: SkillRule[] = [
  { id: 'r1', when: { kind: 'allyHpBelow', percent: 50 }, then: { kind: 'skill', skillId: SKILL.AL_HEAL, level: 10 } },
  { id: 'r2', when: { kind: 'all', conditions: [{ kind: 'fightStart' }, { kind: 'targetIsBoss' }] }, then: { kind: 'skill', skillId: BLESSING, level: 10 } },
  { id: 'r3', enabled: false, when: { kind: 'allyDead' }, then: { kind: 'skill', skillId: RESURRECTION, level: 4 } }
]

/** Sets fields on a character straight in the store (the skills a Priest of this level would have learned). */
function patch(id: string, change: Partial<Character>) {
  const state = store().state
  runtime.store!.setState({ state: { ...state, characters: { ...state.characters, [id]: { ...state.characters[id]!, ...change } } } })
}

beforeEach(() => {
  runtime.refuse = null
  runtime.store = createGameStore(data, 7)
  runtime.commands.length = 0
  give({ kind: 'createCharacter', name: 'Mira', gender: 'Female', hair: { style: 1, color: 0 } })
  give({ kind: 'setDebug', on: true })
  give({ kind: 'debugSetLevel', characterId: 'c1', baseLevel: 70, jobLevel: 40, job: 'Priest' })
  patch('c1', { skills: { [SKILL.AL_HEAL]: 10, [BLESSING]: 10, [INCREASE_AGI]: 10 } })
  give({ kind: 'setSkillRules', characterId: 'c1', rules: MIRA_RULES })
})
afterEach(cleanup)

function openRules() {
  render(<CharacterScreen />)
  fireEvent.click(screen.getByRole('tab', { name: 'Rules' }))
}

describe('Character screen: skill rules (stage 5)', () => {
  it('lists the rules as in the mockup: number and condition, action and level, whom it goes at', () => {
    openRules()
    expect(screen.getByText('Skill rules · Mira (Priest)')).toBeTruthy()
    expect(screen.getByText("1. When an ally's HP is under 50%")).toBeTruthy()
    expect(screen.getByText('Heal Lv 10')).toBeTruthy()
    expect(screen.getByText('lowest-HP ally')).toBeTruthy()
    expect(screen.getByText('2. When all of: the fight starts · the target is a boss')).toBeTruthy()
    // Resurrection is not learned: the row says so instead of a target.
    expect(screen.getByText('Resurrection Lv 4')).toBeTruthy()
    expect(screen.getByText('not learned yet')).toBeTruthy()
  })

  it('the switch turns a rule off and back on without deleting it', () => {
    openRules()
    fireEvent.click(screen.getByLabelText('Rule 1 on'))
    expect(rules()[0]).toMatchObject({ id: 'r1', enabled: false })
    expect(rules()).toHaveLength(3)
    fireEvent.click(screen.getByLabelText('Rule 1 on'))
    expect(rules()[0]).toEqual(MIRA_RULES[0])
  })

  it('adds a rule with two conditions joined by "Any of these"', () => {
    openRules()
    fireEvent.click(screen.getByTestId('new-rule'))
    expect(screen.getByText('New rule')).toBeTruthy()
    fireEvent.click(screen.getByTestId('add-condition'))
    fireEvent.click(screen.getByRole('button', { name: 'Target is a boss' }))
    fireEvent.click(screen.getByTestId('condition-done'))
    fireEvent.click(screen.getByTestId('add-condition'))
    fireEvent.click(screen.getByRole('button', { name: "Ally's HP under" }))
    fireEvent.click(screen.getByTestId('condition-done'))
    fireEvent.click(screen.getByTestId('mode-any'))
    fireEvent.click(screen.getByRole('button', { name: 'Increase AGI' }))
    fireEvent.click(screen.getByTestId('submit-rule'))
    expect(rules()).toHaveLength(4)
    expect(rules()[3]).toEqual({
      id: 'r4',
      when: { kind: 'any', conditions: [{ kind: 'targetIsBoss' }, { kind: 'allyHpBelow', percent: 30 }] },
      then: { kind: 'skill', skillId: INCREASE_AGI, level: 10 }
    })
    expect(screen.queryByTestId('rule-editor')).toBeNull()
  })

  it('a refused Save and a refused Delete show the real reason inside the editor popup', () => {
    openRules()
    fireEvent.click(screen.getByLabelText('Edit rule 1'))
    runtime.refuse = 'setSkillRules'
    fireEvent.click(screen.getByTestId('submit-rule'))
    expect(screen.getByTestId('rule-editor')).toBeTruthy()
    expect(screen.queryByText('The rule was not saved.')).toBeNull()
    // Two lines on the screen, one inside the popup that covers them.
    expect(screen.getAllByText('Refused for the test.')).toHaveLength(3)
    fireEvent.click(screen.getByTestId('cancel-rule'))
    fireEvent.click(screen.getByLabelText('Edit rule 1'))
    fireEvent.click(screen.getByTestId('delete-rule'))
    expect(screen.getByTestId('rule-editor')).toBeTruthy()
    expect(screen.getAllByText('Refused for the test.')).toHaveLength(3)
  })

  it('a new rule shows no red text until Save was tried once', () => {
    openRules()
    fireEvent.click(screen.getByTestId('new-rule'))
    expect(screen.queryByText('Choose which skill to use.')).toBeNull()
    fireEvent.click(screen.getByTestId('submit-rule'))
    expect(screen.getByText('Choose which skill to use.')).toBeTruthy()
  })

  it('a skill not learned is not offered, and an attack skill cannot be aimed at an ally', () => {
    openRules()
    fireEvent.click(screen.getByTestId('new-rule'))
    expect(screen.queryByRole('button', { name: 'Resurrection' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Heal' }))
    expect((screen.getByTestId('aim-ally') as HTMLButtonElement).disabled).toBe(false)
    expect((screen.getByTestId('aim-self') as HTMLButtonElement).disabled).toBe(false)
  })

  it('edits rule 2: removes a condition and saves; deletes rule 1', () => {
    openRules()
    fireEvent.click(screen.getByLabelText('Edit rule 2'))
    expect(screen.getByText('Edit rule 2')).toBeTruthy()
    fireEvent.click(screen.getByTestId('remove-condition-1'))
    fireEvent.click(screen.getByTestId('submit-rule'))
    expect(rules()[1]).toEqual({ ...MIRA_RULES[1], when: { kind: 'targetIsBoss' } })
    fireEvent.click(screen.getByLabelText('Edit rule 1'))
    fireEvent.click(screen.getByTestId('delete-rule'))
    expect(rules().map((rule) => rule.id)).toEqual(['r2', 'r3'])
  })

  it('copies the list only within the job line; skills the target lacks arrive switched off', () => {
    give({ kind: 'createCharacter', name: 'Tobin', gender: 'Male', hair: { style: 1, color: 0 } })
    give({ kind: 'debugSetLevel', characterId: 'c2', baseLevel: 50, jobLevel: 30, job: 'Priest' })
    patch('c2', { skills: { [SKILL.AL_HEAL]: 10 } })
    give({ kind: 'createCharacter', name: 'Aldric', gender: 'Male', hair: { style: 1, color: 0 } })
    give({ kind: 'debugSetLevel', characterId: 'c3', baseLevel: 60, jobLevel: 40, job: 'Knight' })
    const aldricBefore = rules('c3')
    openRules()
    fireEvent.click(screen.getByTestId('copy-rules'))
    expect(screen.getByText("Copy Mira's 3 rules to:")).toBeTruthy()
    expect(screen.getByText('another job line: not offered')).toBeTruthy()
    expect(screen.getByText('1 rule uses a skill Tobin has not learned; copied switched off')).toBeTruthy()
    expect((screen.getByLabelText('Copy to Aldric') as HTMLInputElement).disabled).toBe(true)
    fireEvent.click(screen.getByLabelText('Copy to Tobin'))
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }))
    expect(rules('c2').map((rule) => [rule.id, rule.enabled])).toEqual([['r1', undefined], ['r2', false], ['r3', false]])
    expect(rules('c3')).toEqual(aldricBefore)
  })

  it('drops a chosen character that left the job line before Copy is pressed', () => {
    give({ kind: 'createCharacter', name: 'Tobin', gender: 'Male', hair: { style: 1, color: 0 } })
    give({ kind: 'debugSetLevel', characterId: 'c2', baseLevel: 50, jobLevel: 30, job: 'Priest' })
    openRules()
    fireEvent.click(screen.getByTestId('copy-rules'))
    fireEvent.click(screen.getByLabelText('Copy to Tobin'))
    const tobinBefore = rules('c2')
    act(() => patch('c2', { job: 'Knight' }))
    expect((screen.getByRole('button', { name: 'Copy' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }))
    expect(rules('c2')).toEqual(tobinBefore)
    expect(runtime.commands.some((c) => c.kind === 'setSkillRules' && c.characterId === 'c2')).toBe(false)
  })
})
