import { CURRENT_SAVE_VERSION, createNewGame, serializeSave, textChecksum } from '@ro-idle/game-core'
import { describe, expect, it } from 'vitest'
import { readEnvelope, wrapSave } from './envelope.ts'

const save = serializeSave(createNewGame(1))
const file = wrapSave(save, 1_700_000_000_000, '0.1.0')

describe('the envelope around a save', () => {
  it('reads back what was wrapped', () => {
    const opened = readEnvelope(file)
    expect(opened).toMatchObject({
      envelope: { format: 1, savedAtWallMs: 1_700_000_000_000, appVersion: '0.1.0', saveVersion: CURRENT_SAVE_VERSION, save }
    })
  })

  it('calls a file cut at any length damaged', () => {
    for (let length = 0; length < file.length; length += 7) {
      expect(readEnvelope(file.slice(0, length)), `cut at ${length}`).toMatchObject({ problem: 'damaged' })
    }
  })

  it('notices a change in any field: the save, the time, the versions', () => {
    const changed = (from: string, to: string): string => {
      expect(file).toContain(from)
      return file.replace(from, to)
    }
    expect(readEnvelope(changed('1700000000000', '1700000000001'))).toMatchObject({ problem: 'damaged' })
    expect(readEnvelope(changed('"0.1.0"', '"0.1.1"'))).toMatchObject({ problem: 'damaged' })
    expect(readEnvelope(changed(`"saveVersion":${CURRENT_SAVE_VERSION}`, `"saveVersion":${CURRENT_SAVE_VERSION - 1}`))).toMatchObject({ problem: 'damaged' })
    expect(readEnvelope(changed(save.slice(20, 30), save.slice(20, 29) + (save[29] === 'A' ? 'B' : 'A')))).toMatchObject({ problem: 'damaged' })
  })

  it('calls anything else damaged, without throwing', () => {
    for (const text of ['', 'hello', 'null', '[]', '42', '{}', '{"format":1}', '{"format":0,"save":"x"}', save]) {
      expect(readEnvelope(text), text.slice(0, 20)).toMatchObject({ problem: 'damaged' })
    }
  })

  it('recognises a file from a newer game by its format or its save version, whatever else it holds', () => {
    expect(readEnvelope('{"format":2,"body":"something new"}')).toMatchObject({ problem: 'newer' })
    // What a newer game would write in this same format: its own save version, and a checksum to match.
    const version = CURRENT_SAVE_VERSION + 1
    const newer = { format: 1, savedAtWallMs: 5, appVersion: '9.0.0', saveVersion: version, checksum: textChecksum(`5|9.0.0|${version}|${save}`), save }
    expect(readEnvelope(JSON.stringify(newer))).toMatchObject({ problem: 'newer' })
  })

  it('without an online revision the file is exactly what earlier builds wrote, checksum included', () => {
    const at = 1_700_000_000_000
    expect(JSON.parse(file)).toEqual({
      format: 1,
      savedAtWallMs: at,
      appVersion: '0.1.0',
      saveVersion: CURRENT_SAVE_VERSION,
      checksum: textChecksum(`${at}|0.1.0|${CURRENT_SAVE_VERSION}|${save}`),
      save
    })
    expect(readEnvelope(file)).toMatchObject({ envelope: { online: null } })
  })

  it('keeps the online link (stage 7) and notices when any part of it is changed', () => {
    const online = { account: 'user-1', baseRevision: 12, unanswered: '40:123' }
    const synced = wrapSave(save, 5, '1.0.0', online)
    expect(readEnvelope(synced)).toMatchObject({ envelope: { online, save } })
    expect(readEnvelope(synced.replace('"baseRevision":12', '"baseRevision":13'))).toMatchObject({ problem: 'damaged' })
    expect(readEnvelope(synced.replace('"account":"user-1"', '"account":"user-2"'))).toMatchObject({ problem: 'damaged' })
    expect(readEnvelope(synced.replace('"unanswered":"40:123"', '"unanswered":null'))).toMatchObject({ problem: 'damaged' })
    expect(readEnvelope(synced.replace(/,"online":\{[^}]*\}/, ''))).toMatchObject({ problem: 'damaged' })
    expect(readEnvelope(synced.replace('"baseRevision":12', '"baseRevision":"12"'))).toMatchObject({ problem: 'damaged' })
    expect(readEnvelope(synced.replace('"baseRevision":12', '"baseRevision":0'))).toMatchObject({ problem: 'damaged' })
    const firstUploadLost = { account: 'user-1', baseRevision: null, unanswered: '40:123' }
    expect(readEnvelope(wrapSave(save, 5, '1.0.0', firstUploadLost))).toMatchObject({ envelope: { online: firstUploadLost } })
  })
})
