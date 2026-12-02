import type { Command, PartyId } from '@ro-idle/game-core'
import { BossQueuePanel } from './BossQueuePanel.tsx'
import { monsterPower, partyPower } from '@ro-idle/game-core'
import { PowerHint } from '../../ui/PowerHint.tsx'
import { useMemo, useState } from 'react'
import { Pressable, StyleSheet, Switch, View } from 'react-native'
import { mapDisplayName } from '../../data/map-names.ts'
import { dispatch, gameStore, useGame } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { Popup } from '../../ui/Popup.tsx'
import { Scroller } from '../../ui/Scroller.tsx'
import { Text } from '../../ui/Text.tsx'
import { Window } from '../../ui/Window.tsx'
import { colors, minTouch } from '../../ui/theme.ts'
import { bossRows, partyChoices, type BossRow } from './bosses-view.ts'
import { cancelHuntLosesFight, sendLosesFight } from './party-rows.ts'
import { useSendConfirm } from './SendConfirm.tsx'

type Note = { text: string; good: boolean }

/**
 * MVP bosses (stage 6 Task 3): every fixed MVP spawn with its timer — alive or the time left, the last MVP — and a
 * switch to be told when it is back (`watchBoss`). Tapping a boss opens the hunt window: pick a party, whether it
 * stays to fight the boss at every respawn, and send it (`huntBoss`), or call a hunt off (`cancelBossHunt`).
 */
export function BossesScreen() {
  const data = useGame((store) => store.data)
  // Redone each game second (the time left), and whenever a timer or a party changes.
  const second = useGame((store) => Math.floor(store.state.clockMs / 1000))
  const bosses = useGame((store) => store.state.bosses)
  const parties = useGame((store) => store.state.parties)
  const characters = useGame((store) => store.state.characters)
  const rows = useMemo(() => bossRows(gameStore.getState().state, data, mapDisplayName), [second, bosses, parties, characters, data])
  const [openKey, setOpenKey] = useState<string | null>(null)
  const [note, setNote] = useState<Note | null>(null)
  const open = openKey === null ? undefined : rows.find((row) => row.key === openKey)
  const up = rows.filter((row) => row.up).length

  /** Sends a command and keeps its refusal (in the engine's words) or `success`. */
  const send = (command: Command, success: string): boolean => {
    const error = dispatch(command)
    setNote(error === null ? { text: success, good: true } : { text: error.message, good: false })
    return error === null
  }

  return (
    <Scroller contentStyle={{ padding: 12, gap: 10 }}>
      <BossQueuePanel />
      <Text kind="small" tone="muted">
        {`${rows.length} MVP spawns · ${up} alive now. Watched bosses raise an alert when they are back. Tap a boss to send a party.`}
      </Text>
      {note !== null && openKey === null ? (
        <Text kind="label" tone={note.good ? 'good' : 'bad'}>
          {note.text}
        </Text>
      ) : null}
      <Window title="Boss timers">
        {rows.map((row, index) => (
          <BossLine
            key={row.key}
            row={row}
            last={index === rows.length - 1}
            onOpen={() => {
              setNote(null)
              setOpenKey(row.key)
            }}
            onWatch={(watched) => send({ kind: 'watchBoss', key: row.key, watched }, watched ? `Watching ${row.name}.` : `No longer watching ${row.name}.`)}
          />
        ))}
      </Window>
      {open !== undefined ? <HuntPopup row={open} note={note} onSend={send} onClose={() => setOpenKey(null)} /> : null}
    </Scroller>
  )
}

/** One boss: name and level, map, alive or time left, last MVP and hunt; the watch switch on the right. */
function BossLine({ row, last, onOpen, onWatch }: { row: BossRow; last: boolean; onOpen: () => void; onWatch: (watched: boolean) => void }) {
  const recommended = useGame(s => { const mob = s.data.mob(row.mobId); return mob ? monsterPower(mob) : 0 })
  const power = useGame(s => { const party = s.state.parties[s.watchPartyId ?? '']; return party ? partyPower(party, s.state, s.data) : 0 })
  return (
    <View style={[styles.row, !last && styles.line]} testID={`boss-${row.key}`}>
      <Pressable onPress={onOpen} accessibilityRole="button" testID={`open-${row.key}`} style={{ flex: 1, minWidth: 0 }}>
        <Text kind="heading" numberOfLines={1} style={{ color: colors.link }}>
          {`${row.name} (Lv ${row.level})`}
        </Text>
        <Text kind="small" tone="muted" numberOfLines={1}>
          {row.mapText}
        </Text>
        <PowerHint power={power} recommended={recommended} />
        <Text kind="small" tone={row.up ? 'good' : 'normal'}>
          {[row.statusText, row.lastMvpText, row.hunt === null ? null : `Hunted by ${row.hunt.partyName}${row.hunt.auto ? ' (stays)' : ''}`].filter((part) => part !== null).join(' · ')}
        </Text>
      </Pressable>
      <View style={styles.watch}>
        <Text kind="small" tone="muted">
          Watch
        </Text>
        <Switch value={row.watched} onValueChange={onWatch} accessibilityLabel={`Watch ${row.name} on ${row.mapText}`} trackColor={{ false: '#c4cce4', true: colors.accent }} />
      </View>
    </View>
  )
}

/** Sends a party after one boss, or calls its hunt off. */
function HuntPopup({ row, note, onSend, onClose }: { row: BossRow; note: Note | null; onSend: (command: Command, success: string) => boolean; onClose: () => void }) {
  const parties = useGame((store) => store.state.parties)
  const choices = useMemo(() => partyChoices(gameStore.getState().state), [parties])
  const [partyId, setPartyId] = useState<PartyId | null>(row.hunt?.partyId ?? choices[0]?.key ?? null)
  const [auto, setAuto] = useState(row.hunt?.auto ?? false)
  const hunting = row.hunt !== null
  const confirm = useSendConfirm()

  return (
    <>
      {confirm.popup}
      <Popup
        visible
        title={`Hunt ${row.name}`}
        onRequestClose={onClose}
        buttons={[
          { label: 'Close', onPress: onClose },
          ...(hunting && row.hunt !== null
            ? [
                {
                  label: 'Cancel hunt',
                  onPress: () => {
                    const hunter = row.hunt!
                    const party = gameStore.getState().state.parties[hunter.partyId]
                    confirm.ask(`Calling off the hunt of ${hunter.partyName}`, cancelHuntLosesFight(party), () =>
                      onSend({ kind: 'cancelBossHunt', partyId: hunter.partyId }, `${hunter.partyName} called off the hunt.`)
                    )
                  }
                }
              ]
            : []),
          {
            label: 'Send party',
            disabled: partyId === null,
            onPress: () => {
              if (partyId === null) return
              const name = choices.find((one) => one.key === partyId)?.label ?? partyId
              const party = gameStore.getState().state.parties[partyId]
              const bossMap = row.key.slice(0, row.key.indexOf(':'))
              confirm.ask(`Sending ${name} to hunt ${row.name}`, sendLosesFight(party, bossMap), () =>
                onSend({ kind: 'huntBoss', partyId, key: row.key, auto }, `${name} is on its way to ${row.name}.`)
              )
            }
          }
        ]}
      >
        <View style={{ gap: 6 }}>
          <Text kind="small" tone="muted">
            {`${row.mapText} · ${row.statusText} · MVP exp ${row.mvpExp.toLocaleString('en-US')}`}
          </Text>
          {hunting ? <Text kind="label">{`Hunted now by ${row.hunt!.partyName}${row.hunt!.auto ? ', staying for every respawn' : ''}.`}</Text> : null}
          <Text kind="label" tone="muted">
            Party
          </Text>
          {choices.length === 0 ? (
            <Text tone="muted">The account has no party yet.</Text>
          ) : (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
              {choices.map((one) => (
                <Button key={one.key} label={one.label} minWidth={64} selected={one.key === partyId} onPress={() => setPartyId(one.key)} testID={`hunt-party-${one.key}`} />
              ))}
            </View>
          )}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: minTouch }}>
            <View style={{ flex: 1 }}>
              <Text kind="heading">Stay for every respawn</Text>
              <Text kind="small" tone="muted">
                Off: the party goes back to its map after the kill.
              </Text>
            </View>
            <Switch value={auto} onValueChange={setAuto} accessibilityLabel="Stay for every respawn" trackColor={{ false: '#c4cce4', true: colors.accent }} />
          </View>
          {note !== null ? (
            <Text kind="label" tone={note.good ? 'good' : 'bad'}>
              {note.text}
            </Text>
          ) : null}
        </View>
      </Popup>
    </>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6, minHeight: 56 },
  line: { borderBottomWidth: 1, borderBottomColor: colors.line },
  watch: { alignItems: 'center', gap: 2 }
})
