import { usePathname } from 'expo-router'
import { useEffect, useRef } from 'react'
import { AppState } from 'react-native'
import { assetIndex } from '../data/asset-index.ts'
import { useSaveStatus } from '../save/app-save.ts'
import { useGame } from '../store/use-game.ts'
import { effectiveMusicVolume, useAudioPreferences } from './audio-preferences.ts'
import { chooseTrack, MusicDirector } from './music-director.ts'
import { createMusicVoice } from './music-voice'

let director: MusicDirector | null = null
function getDirector(): MusicDirector {
  director ??= new MusicDirector((track) => {
    const source = assetIndex.musicSource(track)
    return source === null ? null : createMusicVoice(source, track)
  })
  return director
}

/**
 * Background music for the whole app, run from the root layout: the client's login track on the title and
 * creation screens, else the track of the map the watched party (the one on the Fight screen) stands on. Pauses
 * while the app is in the background. Silent, without errors, when the music was not bundled.
 */
export function useMusic(): void {
  const prefs = useAudioPreferences()
  const pathname = usePathname()
  const phase = useSaveStatus((status) => status.phase)
  const hasCharacter = useGame((store) => Object.keys(store.state.characters).length > 0)
  const where = useGame((store) => {
    const party = store.watchPartyId === null ? undefined : store.state.parties[store.watchPartyId]
    return party === undefined ? '' : `${party.location}\n${party.targetMap ?? ''}\n${party.town}`
  })
  const current = useRef<string | null>(null)

  const onTitle = phase !== 'ready' || !hasCharacter || pathname.startsWith('/create')
  useEffect(() => {
    const track = chooseTrack({
      onTitle,
      loginTrack: assetIndex.loginMusic(),
      maps: where === '' ? [] : where.split('\n'),
      trackOf: (map) => assetIndex.mapMusic(map),
      current: current.current
    })
    current.current = track
    getDirector().setTrack(track)
  }, [onTitle, where])

  const volume = effectiveMusicVolume(prefs)
  useEffect(() => getDirector().setVolume(volume), [volume])

  useEffect(() => {
    getDirector().setActive(AppState.currentState !== 'background' && AppState.currentState !== 'inactive')
    const subscription = AppState.addEventListener('change', (state) => getDirector().setActive(state === 'active'))
    return () => subscription.remove()
  }, [])
}
