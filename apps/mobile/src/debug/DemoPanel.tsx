import { useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Chip } from '../render/demo/controls.tsx'
import { gameStore, useCharacter, useFeed, useGame, useWatchedParty } from '../store/use-game.ts'
import { clockText, eventText } from './event-text.ts'
import { DEMO_MAP, playDemo } from './play-demo.ts'

const LOG_LINES = 20

/** What the watched party is doing, in a few words, from the state alone. */
function PartyLine() {
  const party = useWatchedParty()
  const leader = useCharacter(party?.members[0] ?? '')
  if (party === undefined) return <Text style={styles.line}>No character yet.</Text>
  return (
    <Text style={styles.line}>
      {party.name}: {party.activity.kind} at {party.location}
      {leader === undefined ? '' : ` · base level ${leader.baseLevel}, ${leader.baseExp} exp, ${leader.hp} HP`}
    </Text>
  )
}

/** The last events of the watched party as text, newest first. */
function EventLog() {
  const feed = useFeed()
  const data = useGame((store) => store.data)
  return (
    <View style={styles.log}>
      {feed.length === 0 ? <Text style={styles.dim}>No events yet. A new character walks 2 minutes to the map first.</Text> : null}
      {feed
        .slice(-LOG_LINES)
        .reverse()
        .map((entry) => (
          <Text key={entry.seq} style={styles.event}>
            {clockText(entry.atMs)}  {eventText(entry.event, data)}
          </Text>
        ))}
    </View>
  )
}

/**
 * Debug → Loop's "play" demo: one press makes a character through real commands and sends it to farm, and the
 * loop that is already running plays it. A refused command is shown as the engine worded it.
 */
export function DemoPanel() {
  const [refusal, setRefusal] = useState<string | null>(null)
  const characters = useGame((store) => Object.keys(store.state.characters).length)
  const zeny = useGame((store) => store.state.account.zeny)

  const play = (): void => {
    const { dispatch } = gameStore.getState()
    const error = playDemo(`Demo${characters + 1}`, dispatch, () => gameStore.getState().state)
    setRefusal(error === null ? null : `${error.kind}: ${error.message}`)
  }
  const refuse = (): void => {
    const error = gameStore.getState().dispatch({ kind: 'setPartyMap', partyId: 'nobody', map: DEMO_MAP })
    setRefusal(error === null ? null : `${error.kind}: ${error.message}`)
  }

  return (
    <View>
      <View style={styles.buttons}>
        <Chip text={`Play: new character → ${DEMO_MAP}`} onPress={play} />
        <Chip text="Send a command that is refused" onPress={refuse} />
      </View>
      {refusal === null ? null : <Text style={styles.refusal}>Refused — {refusal}</Text>}
      <Text style={styles.line}>
        Characters: {characters} · zeny: {zeny}
      </Text>
      <PartyLine />
      <EventLog />
    </View>
  )
}

const styles = StyleSheet.create({
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
  line: { color: '#d0d0dc', fontSize: 14, marginBottom: 4 },
  refusal: { color: '#ff9a8c', fontSize: 14, marginBottom: 4 },
  log: { marginTop: 6, gap: 2 },
  dim: { color: '#9a9ab0', fontSize: 13 },
  event: { color: '#e6e6f0', fontSize: 13, fontVariant: ['tabular-nums'] }
})
