import { useEffect } from 'react'
import { Platform, Vibration } from 'react-native'
import { assetIndex } from '../data/asset-index.ts'
import { gameStore } from '../store/use-game.ts'
import { audioPreferences, loadAudioPreferences } from './audio-preferences.ts'
// No file extension: the web build (and the exe) takes `cue-player.web.ts`.
import { createCuePlayer } from './cue-player'
import { createCueListener } from './cues.ts'

/**
 * Sound cues for the whole app, run once from the root layout: level up, card drop, wipe and job change of the
 * watched party, from the RO client's sounds, at the music volume and only while the Sound switch is on. It reads
 * the store through a subscription, so the layout never re-renders for it. Silent, without errors, when the cue
 * files were not bundled. On Android level up and job change also give a short buzz.
 */
export function useSoundCues(): void {
  useEffect(() => {
    loadAudioPreferences()
    const player = createCuePlayer((cue) => assetIndex.soundSource(cue))
    const listen = createCueListener({
      play: (cue, volume) => player.play(cue, volume),
      ...(Platform.OS === 'android' && { vibrate: () => Vibration.vibrate(20) }),
      prefs: () => audioPreferences.getState(),
      nowMs: () => Date.now()
    })
    listen(gameStore.getState())
    const unsubscribe = gameStore.subscribe((store) => listen(store))
    return () => {
      unsubscribe()
      player.release()
    }
  }, [])
}
