import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import type { Stat } from '@ro-idle/game-data'
import { jobChangeOptions, type Character } from '@ro-idle/game-core'
import { useGame, useParty } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { Text } from '../../ui/Text.tsx'
import { Window } from '../../ui/Window.tsx'
import { colors } from '../../ui/theme.ts'
import { CharacterCard } from './CharacterCard.tsx'
import { ConfirmPopup } from './ConfirmPopup.tsx'
import { headerView } from './header-view.ts'
import { JobChangePopup } from './JobChangePopup.tsx'
import { waitingLine } from './job-change-view.ts'
import { useNotice } from './notice.tsx'
import { affordableRaises, derivedLines, statRows, weightText } from './stat-rows.ts'
import { useDerived } from './use-derived.ts'

/** Status: the card, the six stats with their + buttons, the derived numbers, and the reset and job change buttons. */
export function StatusTab({ character }: { character: Character }) {
  const data = useGame((store) => store.data)
  const party = useParty(character.partyId ?? '')
  const derived = useDerived(character)
  const { send, say } = useNotice()
  const [perPress, setPerPress] = useState<1 | 10>(1)
  const [confirmReset, setConfirmReset] = useState(false)
  const [jobPopup, setJobPopup] = useState(false)
  const jobs = jobChangeOptions(character, data)
  // Whole minutes are enough for the waiting line, so the tab does not redraw on every frame.
  const minute = useGame((store) => Math.floor(store.state.clockMs / 60_000))
  const waiting = waitingLine(character, minute * 60_000, data)
  const lines = derivedLines(derived)

  const rows = statRows(character, derived)

  // One command per point, so a refusal in the middle stops there and says why.
  const raise = (stat: Stat): void => {
    const times = affordableRaises(character, stat, perPress)
    for (let done = 0; done < Math.max(times, 1); done++) if (!send({ kind: 'raiseStat', characterId: character.id, stat })) return
  }

  return (
    <>
      <CharacterCard character={character} view={headerView(character, party, derived, data)} />
      <View style={{ height: 6 }} />
      <Window title="Status">
        <View style={styles.pointsLine}>
          <Text kind="heading">Stat points</Text>
          <Text kind="heading">
            {character.statPoints}
          </Text>
        </View>
        <View style={styles.perPress}>
          <Text kind="small" tone="muted" style={{ flex: 1 }}>
            Points spent per press
          </Text>
          <Button label="×1" selected={perPress === 1} onPress={() => setPerPress(1)} minWidth={52} testID="per-press-1" />
          <Button label="×10" selected={perPress === 10} onPress={() => setPerPress(10)} minWidth={52} testID="per-press-10" />
        </View>
        {rows.map((row) => (
          <View key={row.stat} style={styles.statRow}>
            <Text kind="heading" style={{ width: 40 }}>
              {row.label}
            </Text>
            <Text kind="body" style={{ width: 62 }}>
              {row.base}
              {row.bonus !== 0 ? <Text kind="small" tone="muted">{` ${row.bonus > 0 ? '+' : ''}${row.bonus}`}</Text> : null}
            </Text>
            <Text kind="small" tone="muted" style={{ flex: 1 }}>
              {row.cost === null ? 'at the top' : `${row.cost} ${row.cost === 1 ? 'point' : 'points'}`}
            </Text>
            <Button label="+" disabled={!row.canRaise} onPress={() => raise(row.stat)} minWidth={52} testID={`raise-${row.stat}`} />
          </View>
        ))}
        <View style={styles.derived}>
          {Array.from({ length: lines.length / 2 }, (_, index) => (
            <View key={index} style={styles.derivedRow}>
              {[lines[index * 2]!, lines[index * 2 + 1]!].map((line) => (
                <View key={line.label} style={styles.derivedCell}>
                  <Text kind="label">{line.label}</Text>
                  <Text kind="number">
                    {line.value}
                  </Text>
                </View>
              ))}
            </View>
          ))}
          <View style={styles.derivedRow}>
            <View style={[styles.derivedCell, { flex: 1 }]}>
              <Text kind="label">Weight</Text>
              <Text kind="number">{weightText(derived)}</Text>
            </View>
          </View>
        </View>
        {waiting === null ? null : (
          <Text kind="small" tone="muted" style={{ marginTop: 8 }}>
            {waiting}
          </Text>
        )}
        <View style={styles.buttons}>
          <Button label="Reset stats" onPress={() => setConfirmReset(true)} minWidth={110} testID="reset-stats" />
          {jobs.length > 0 && waiting === null ? <Button label="Change job" onPress={() => setJobPopup(true)} minWidth={110} testID="change-job" /> : null}
        </View>
      </Window>
      <ConfirmPopup
        visible={confirmReset}
        title="Reset stats"
        text="Every stat goes back to 1 and the points come back to spend again. It costs nothing."
        confirmLabel="Reset"
        onCancel={() => setConfirmReset(false)}
        onConfirm={() => {
          if (send({ kind: 'resetStats', characterId: character.id })) setConfirmReset(false)
        }}
      />
      <JobChangePopup
        visible={jobPopup}
        character={character}
        options={jobs}
        data={data}
        onClose={() => {
          setJobPopup(false)
          say(null)
        }}
      />
    </>
  )
}

const styles = StyleSheet.create({
  pointsLine: { flexDirection: 'row', justifyContent: 'space-between', paddingBottom: 4 },
  perPress: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  statRow: { flexDirection: 'row', alignItems: 'center', minHeight: 48, borderBottomWidth: 1, borderBottomColor: colors.line },
  derived: { marginTop: 8 },
  derivedRow: { flexDirection: 'row', gap: 16 },
  derivedCell: { flex: 1, flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4, borderBottomWidth: 1, borderBottomColor: colors.line },
  buttons: { flexDirection: 'row', gap: 8, marginTop: 10 }
})
