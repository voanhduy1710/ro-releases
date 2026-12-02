import { describe, expect, it } from 'vitest'
import { DEFAULT_AUDIO, effectiveMusicVolume, readAudio } from './audio-settings.ts'
import { createAssetIndex, type GeneratedAssets } from '../data/asset-lookup.ts'

describe('readAudio', () => {
  it('defaults to music on at half volume', () => {
    expect(readAudio(null)).toEqual({ sound: true, music: true, musicVolume: 0.5 })
    expect(readAudio('not json')).toEqual(DEFAULT_AUDIO)
    expect(readAudio('null')).toEqual(DEFAULT_AUDIO)
  })
  it('keeps stored choices and clamps the volume', () => {
    expect(readAudio('{"sound":false,"music":false,"musicVolume":0.2}')).toEqual({ sound: false, music: false, musicVolume: 0.2 })
    expect(readAudio('{"musicVolume":7}').musicVolume).toBe(1)
    expect(readAudio('{"musicVolume":"loud"}').musicVolume).toBe(0.5)
  })
  it('plays at 0 when sound or music is off', () => {
    expect(effectiveMusicVolume({ sound: true, music: true, musicVolume: 0.4 })).toBe(0.4)
    expect(effectiveMusicVolume({ sound: false, music: true, musicVolume: 0.4 })).toBe(0)
    expect(effectiveMusicVolume({ sound: true, music: false, musicVolume: 0.4 })).toBe(0)
  })
})

describe('music lookups', () => {
  const base: GeneratedAssets = { monsters: {}, bodies: {}, heads: {}, items: {}, ui: {}, skillIcons: {}, mapNames: {} }
  it('answers null for everything when no music was bundled', () => {
    const index = createAssetIndex(base)
    expect(index.mapMusic('prontera')).toBeNull()
    expect(index.loginMusic()).toBeNull()
    expect(index.musicSource('08')).toBeNull()
  })
  it('gives a map’s track only when its file is bundled', () => {
    const index = createAssetIndex({ ...base, music: { login: '01', maps: { prontera: '08', geffen: '13', constructor: '08' }, tracks: { '01': () => 1, '08': () => 8 } } })
    expect(index.loginMusic()).toBe('01')
    expect(index.mapMusic('prontera')).toBe('08')
    expect(index.mapMusic('geffen')).toBeNull()
    expect(index.mapMusic('toString')).toBeNull()
    expect(index.musicSource('08')).toBe(8)
  })
})
