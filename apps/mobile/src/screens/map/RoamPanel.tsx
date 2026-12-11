import { useState } from 'react'
import { View } from 'react-native'
import { tuning } from '@ro-idle/game-core'
import { gameStore, useGame } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { Text } from '../../ui/Text.tsx'
import { TextField } from '../../ui/TextField.tsx'
import { Scroller } from '../../ui/Scroller.tsx'
import { Window } from '../../ui/Window.tsx'
import { NoteLine, useSend } from '../party/use-send.tsx'
import { useSendConfirm } from '../party/SendConfirm.tsx'
import { partiesFightRisk, partyLabel } from '../party/party-rows.ts'
import { leavesTrainingGround, useLeaveTrainingGate } from './use-go-here.tsx'

/**
 * The map to ask the training-ground warning for: the first roam map that leaves the training ground (roam moves the
 * party through every map in turn, so a list that starts on the training ground still leaves it later), else `maps[0]`.
 */
function roamLeavesAt(partyId: string, maps: string[]): string {
  const party = gameStore.getState().state.parties[partyId]
  return (party === undefined ? undefined : maps.find((map) => leavesTrainingGround(party, map))) ?? maps[0] ?? ''
}

/** `onSent` runs after a roam was started (the Fight map sheet closes then, Task 3.3). */
export function RoamPanel({ partyId, maps, areaMaps, expanded, onToggle, onUseArea, onClear, onSent }: { partyId: string; maps: string[]; areaMaps: string[]; expanded: boolean; onToggle(): void; onUseArea(): void; onClear(): void; onSent?: () => void }) {
  const roam = useGame(s => s.state.parties[partyId]?.roam)
  const [mode, setMode] = useState<'kills' | 'minutes'>('minutes')
  const [every, setEvery] = useState(String(tuning.roamDefaultMinutes))
  const { note, send } = useSend()
  const confirm = useSendConfirm()
  const gate = useLeaveTrainingGate()
  return <Window title="Roam">
    <Text kind="small">{roam?.active ? `${roam.maps.length} maps · every ${roam.every} ${roam.mode} · ${roam.kills} kills here` : 'Roam is off'}{roam?.note ? ` · ${roam.note}` : ''}</Text>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
      <Button label={expanded ? 'Close roam editor' : 'Choose roam maps'} selected={expanded} onPress={onToggle} />
      {roam?.active ? <Button label="Stop roaming" onPress={() => send({ kind: 'stopRoam', partyId }, 'Roam stopped; the party keeps its current map.')} /> : null}
    </View>
    {expanded ? <Scroller style={{ flex: 0, flexShrink: 1, flexBasis: 'auto', maxHeight: 180 }} contentStyle={{ gap: 5 }}>
      <Text kind="small">Select maps below in visit order, or use the filtered area. Switches happen between encounters; travel and fight rules still apply.</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
        <Button label={`Use area (${areaMaps.length})`} disabled={!areaMaps.length} onPress={onUseArea} />
        <Button label={`Clear (${maps.length})`} onPress={onClear} />
        <Button label={`Every ${mode}`} onPress={() => { const next = mode === 'kills' ? 'minutes' : 'kills'; setMode(next); setEvery(String(next === 'kills' ? tuning.roamDefaultKills : tuning.roamDefaultMinutes)) }} />
      </View>
      <TextField value={every} onChangeText={setEvery} accessibilityLabel="Roam interval" />
      <Button label={`Start roaming (${maps.length} maps)`} disabled={!maps.length || !Number.isSafeInteger(Number(every)) || Number(every) < 1} onPress={() => gate.check(partyId, roamLeavesAt(partyId, maps), () => confirm.ask('Starting roam', partiesFightRisk(gameStore.getState().state, [partyId]), () => { if (send({ kind: 'setRoam', partyId, maps, mode, every: Number(every) }, `${partyLabel(gameStore.getState().state.parties[partyId])} sets out to roam`)) onSent?.() }))} />
    </Scroller> : null}
    <NoteLine note={note} />
    {gate.popup}
    {confirm.popup}
  </Window>
}
