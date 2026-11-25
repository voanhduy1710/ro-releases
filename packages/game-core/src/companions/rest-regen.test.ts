import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { openDraft } from '../engine/draft.ts'
import { tuning } from '../tuning.ts'
import { restCompanions } from './combatant.ts'
import { HAMI_SKIN, HLIF_BRAIN, homunculusMaxPools, homunculusRow, newHomunculus } from './homunculus.ts'
import { gameWith, withCharacter } from './test-kit.ts'

const data = loadTestData()

/** The homunculus of c1 after `ticks` rest ticks, starting at 1 HP and 1 SP, with these skills. */
function rested(skills: Record<number, number>, ticks: number) {
  const row = homunculusRow(data, 'Lif')
  if (row === undefined) throw new Error('no Lif')
  const h = { ...newHomunculus(data.homunculus.kinds.find((kind) => kind.class === 'Lif')!, 0), hp: 1, sp: 1, skills }
  const draft = openDraft(withCharacter(gameWith(data), 'c1', { job: 'Alchemist', homunculus: h }))
  for (let tick = 1; tick <= ticks; tick++) restCompanions(draft, data, draft.state.characters.c1!, tick)
  return { h: draft.state.characters.c1!.homunculus!, pools: homunculusMaxPools(h) }
}

describe('homunculus rest regen follows its passives (status.cpp:5346-5355)', () => {
  it('Adamantium Skin raises HP regen by 5% per level and Brain Surgery SP regen by 3% per level', () => {
    const plain = rested({}, 10)
    const skin = rested({ [HAMI_SKIN]: 5 }, 10)
    const brain = rested({ [HLIF_BRAIN]: 10 }, 10)
    const gain = (max: number, percent: number) => Math.floor((max * tuning.sitRegenBasisPoints * percent * 10) / 1_000_000)
    expect(plain.h.hp - 1).toBe(gain(plain.pools.maxHp, 100))
    expect(skin.h.hp - 1).toBe(gain(skin.pools.maxHp, 125))
    expect(skin.h.hp).toBeGreaterThan(plain.h.hp)
    expect(skin.h.sp).toBe(plain.h.sp)
    expect(brain.h.sp - 1).toBe(gain(brain.pools.maxSp, 130))
    expect(brain.h.sp).toBeGreaterThan(plain.h.sp)
    expect(brain.h.hp).toBe(plain.h.hp)
  })
})
