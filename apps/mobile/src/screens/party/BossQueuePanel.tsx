import { useState } from 'react'
import { View } from 'react-native'
import { bossTimers, type BossList, type BossQueueEntry } from '@ro-idle/game-core'
import { gameStore, useGame } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { Text } from '../../ui/Text.tsx'
import { TextField } from '../../ui/TextField.tsx'
import { Window } from '../../ui/Window.tsx'
import { Popup } from '../../ui/Popup.tsx'
import { Scroller } from '../../ui/Scroller.tsx'
import { NoteLine, useSend } from './use-send.tsx'
import { useSendConfirm } from './SendConfirm.tsx'
import { partiesFightRisk } from './party-rows.ts'
import { durationText } from '../../store/away.ts'

export function BossQueuePanel() {
  const watched = useGame(s => s.state.parties[s.watchPartyId ?? ''])
  const parties = useGame(s => s.state.parties)
  const [chosen, setChosen] = useState<string | null>(null)
  const party = parties[chosen ?? watched?.id ?? '']
  const clockMs = useGame(s => Math.floor(s.state.clockMs / 1000) * 1000)
  const lists = useGame(s => s.state.account.bossLists)
  const data = useGame(s => s.data)
  const [name, setName] = useState('Boss run')
  const [entries, setEntries] = useState<BossQueueEntry[]>([])
  const [loop, setLoop] = useState(false)
  const [adding, setAdding] = useState(false)
  const { note, send } = useSend()
  const confirm = useSendConfirm()
  const list = { name, entries, loop }
  const start = (value: BossList): void => {
    if (!party) return
    confirm.ask(`Starting the queue for ${party.name}`, partiesFightRisk(gameStore.getState().state, [party.id]), () => send({ kind: 'setBossQueue', partyId: party.id, list: value }))
  }
  const move = (at: number, delta: number): void => {
    const next = [...entries], to = at + delta
    if (to < 0 || to >= next.length) return
    ;[next[at], next[to]] = [next[to]!, next[at]!]
    setEntries(next)
  }
  return <Window title="Boss queue">
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
        {Object.values(parties).filter(p => p.members.length).map(p => <Button key={p.id} label={p.name} selected={party?.id === p.id} onPress={() => setChosen(p.id)} />)}
      </View>
      <Text kind="small">Fight bosses in order. Try available bosses first; when all are on cooldown, wait here for the earliest respawn. A completed queue returns to the farming map.</Text>
      {party?.bossQueue ? <Text kind="small">{party.bossQueue.active ? `${party.bossQueue.waitUntilMs === undefined ? 'Running' : 'Waiting'} ${party.bossQueue.name}: ${party.bossQueue.index + 1} / ${party.bossQueue.entries.length}` : 'Queue stopped'}{party.bossQueue.active && party.bossQueue.waitUntilMs !== undefined ? ` · ${durationText(Math.max(0, party.bossQueue.waitUntilMs - clockMs))} until respawn` : ''}{party.bossQueue.note ? ` · ${party.bossQueue.note}` : ''}</Text> : null}
      <TextField value={name} onChangeText={setName} accessibilityLabel="Queue name" />
      {entries.map((entry, at) => <View key={at} style={{ gap: 3 }}>
        <Text kind="small">{at + 1}. {data.mob(Number(entry.key.split(':')[1]))?.name ?? entry.key} · ×{entry.repeats}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
          <Button label="Up" disabled={at === 0} onPress={() => move(at, -1)} />
          <Button label="Down" disabled={at === entries.length - 1} onPress={() => move(at, 1)} />
          <Button label="−" disabled={entry.repeats <= 1} onPress={() => setEntries(entries.map((e, i) => i === at ? { ...e, repeats: e.repeats - 1 } : e))} />
          <Button label="+" disabled={entry.repeats >= 100} onPress={() => setEntries(entries.map((e, i) => i === at ? { ...e, repeats: e.repeats + 1 } : e))} />
          <Button label="Remove" onPress={() => setEntries(entries.filter((_, i) => i !== at))} />
        </View>
      </View>)}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
        <Button label="Add boss" disabled={entries.length >= 100} onPress={() => setAdding(true)} />
        <Button label={`Loop: ${loop ? 'on' : 'off'}`} selected={loop} onPress={() => setLoop(!loop)} />
        <Button label="Start queue" disabled={!party || !entries.length} onPress={() => start(list)} />
        <Button label="Save list" disabled={!name.trim()} onPress={() => send({ kind: 'saveBossList', list }, 'List saved.')} />
        <Button label="Stop queue" disabled={!party?.bossQueue?.active} onPress={() => { if (party) confirm.ask(`Stopping ${party.name}'s queue`, partiesFightRisk(gameStore.getState().state, [party.id]), () => send({ kind: 'setBossQueue', partyId: party.id, list: { name: party.bossQueue?.name ?? 'Stop', entries: [], loop: false } })) }} />
      </View>
      {(lists ?? []).map(l => <View key={l.name} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
        <Button label={`Run ${l.name}`} onPress={() => { setName(l.name); setEntries(l.entries.map(e => ({ ...e }))); setLoop(l.loop); start(l) }} />
        <Button label="Delete list" onPress={() => send({ kind: 'deleteBossList', name: l.name })} />
      </View>)}
      <NoteLine note={note} />
    </View>
    {confirm.popup}
    <Popup visible={adding} title="Add boss to queue" onRequestClose={() => setAdding(false)} buttons={[{ label: 'Close', onPress: () => setAdding(false) }]}>
      <Scroller style={{ maxHeight: 360 }}>
        {Object.entries(bossTimers(gameStore.getState().state, data)).map(([key, timer]) => <Button key={key} label={`${data.mob(timer.mobId)?.name ?? timer.mobId} · ${timer.map}`} onPress={() => { setEntries([...entries, { key, repeats: 1 }]); setAdding(false) }} />)}
      </Scroller>
    </Popup>
  </Window>
}
