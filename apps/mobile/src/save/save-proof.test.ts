import { describe, expect, it } from 'vitest'
import { getGameData } from '../data/game-data.ts'
import { createFakeStorage } from './fake-storage.ts'
import { SAVE_PROOF_EXPECTED, runSaveProof, saveProofState } from './save-proof.ts'

const data = getGameData()

describe('the save proof', () => {
  it('builds the largest plausible game: 30 characters, 5,000 spare pieces, a fight under way', () => {
    const state = saveProofState(data)
    expect(Object.keys(state.characters)).toHaveLength(30)
    expect(state.characters.c1?.name).toBe('Tên có dấu ✓')
    expect(Object.keys(state.account.storage.pieces)).toHaveLength(5_000 + 2 * 30)
    expect(state.parties.p1?.encounter).not.toBeNull()
  })

  it('gives the pinned text (when the rules change on purpose, put the values printed here into SAVE_PROOF_EXPECTED)', async () => {
    const fake = createFakeStorage()
    const report = await runSaveProof(data, () => performance.now(), fake.storage)
    console.log(
      `save proof: ${report.length} characters; serialise ${report.serializeMs.toFixed(1)} ms, read back ${report.parseMs.toFixed(1)} ms, whole save ${report.saveMs.toFixed(1)} ms`
    )
    expect({ length: report.length, checksum: report.checksum }).toEqual(SAVE_PROOF_EXPECTED)
    expect(report).toMatchObject({ same: true, roundTrip: true, cutRefused: true })
    // The proof leaves no file behind.
    expect([...fake.files.keys()]).toEqual([])
  })
})
