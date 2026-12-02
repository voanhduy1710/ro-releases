import { useState } from 'react'
import { Switch, View } from 'react-native'
import { Button } from '../../ui/Button.tsx'
import { Popup } from '../../ui/Popup.tsx'
import { Scroller } from '../../ui/Scroller.tsx'
import { Text } from '../../ui/Text.tsx'
import { Window } from '../../ui/Window.tsx'
import { setVisualPreference, useVisualPreferences } from '../../ui/preferences.ts'
import { RELEASE_NOTES } from './release-notes.ts'
import { Slider } from '../../ui/Slider.tsx'
import { setAudioPreference, useAudioPreferences } from '../../audio/audio-preferences.ts'

const PAGES = {
  Legals: 'Owner draft — personal fan project. RO Idle is an unofficial Ragnarok Online fan game, unaffiliated with Gravity. Ragnarok Online names, characters and client art © Gravity Co., Ltd. Game data and formula references come from rAthena (GPL). Third-party materials retain their respective licences. The owner must review distribution rights and this text before publication.',
  'Terms of Use': 'Owner draft — this personal fan project is provided as-is, without a promise of availability or support. Keep exported backups of your save. Online saves may be unavailable. Do not misuse the service or access another person’s save. The owner must review these terms before publication.',
  Privacy: 'Owner draft — local play stores the save on your device. Connecting sends your email and password to Supabase Auth over HTTPS; the app does not log passwords. Online saving stores your email/account, save data, version, device label and sync timestamps in the owner’s Supabase project. Only your authenticated account can access its save. Sign out to remove this device’s stored session. To delete your online account and save, ask the project owner to delete the Supabase Auth user; its save is deleted with it. Local saves remain until you clear app data. A self-service deletion button and a public contact address need the owner’s approval.'
}
/** Sound of this device: everything on/off, background music on/off, music volume. Kept outside the save. */
function SoundSettings() {
  const audio = useAudioPreferences()
  const row = { flexDirection: 'row', alignItems: 'center', minHeight: 44 } as const
  return <Window title="Sound">
    <View style={row}>
      <Text style={{ flex: 1 }}>Sound</Text>
      <Switch accessibilityLabel="Sound" value={audio.sound} onValueChange={(value) => setAudioPreference('sound', value)} />
    </View>
    <View style={row}>
      <Text style={{ flex: 1 }}>Music</Text>
      <Switch accessibilityLabel="Music" value={audio.music} disabled={!audio.sound} onValueChange={(value) => setAudioPreference('music', value)} />
    </View>
    <View style={row}>
      <Text style={{ width: 110 }}>Music volume</Text>
      <View style={{ flex: 1 }}><Slider label="Music volume" value={audio.musicVolume} disabled={!audio.sound || !audio.music} onChange={(value) => setAudioPreference('musicVolume', value)} /></View>
      <Text style={{ width: 44, textAlign: 'right' }}>{Math.round(audio.musicVolume * 100)}%</Text>
    </View>
  </Window>
}

export function SettingsPages() {
  const [page, setPage] = useState<keyof typeof PAGES | 'Changelog' | null>(null)
  const visuals = useVisualPreferences()
  return <>
    <Window title="Display">
      {(['reduceAnimations', 'damageNumbers'] as const).map((key) => <View key={key} style={{ flexDirection: 'row', alignItems: 'center', minHeight: 44 }}>
        <Text style={{ flex: 1 }}>{key === 'reduceAnimations' ? 'Reduce animations' : 'Damage numbers'}</Text>
        <Switch accessibilityLabel={key === 'reduceAnimations' ? 'Reduce animations' : 'Damage numbers'} value={visuals[key]} onValueChange={(value) => setVisualPreference(key, value)} />
      </View>)}
    </Window>
    <SoundSettings />
    <Window title="Information">
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
        {(Object.keys(PAGES) as (keyof typeof PAGES)[]).map((key) => <Button key={key} label={key} onPress={() => setPage(key)} />)}
        <Button label="Changelog" onPress={() => setPage('Changelog')} />
      </View>
    </Window>
    <Popup visible={page !== null} title={page ?? ''} onRequestClose={() => setPage(null)} buttons={[{ label: 'Close', onPress: () => setPage(null) }]}>
      <View style={{ maxHeight: 360 }}><Scroller>
        {page === 'Changelog' ? RELEASE_NOTES.map((release) => <View key={release.version} style={{ marginBottom: 12 }}>
          <Text kind="heading">{release.version} · {release.date}</Text>
          {release.notes.map((note) => <Text key={note} style={{ marginTop: 4 }}>• {note}</Text>)}
        </View>) : page !== null ? <Text>{PAGES[page]}</Text> : null}
      </Scroller></View>
    </Popup>
  </>
}
