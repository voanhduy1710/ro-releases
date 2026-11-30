import { useEffect, useState } from 'react'
import { View } from 'react-native'
import { jobChangeRows, jobChangeTable, REBIRTH_JOB, tuning, type Character, type JobChangeView } from '@ro-idle/game-core'
import { gameStore, useGame } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { Gauge } from '../../ui/Gauge.tsx'
import { ItemIcon } from '../../ui/ItemIcon.tsx'
import { Popup } from '../../ui/Popup.tsx'
import { Text } from '../../ui/Text.tsx'
import { Window } from '../../ui/Window.tsx'
import { colors } from '../../ui/theme.ts'
import { CharacterPreview } from './CharacterCard.tsx'
import { checklist, gameTimeText, missingText, startCommand, waitText } from './job-change-view.ts'
import { lossText, partiesFightRisk } from '../party/party-rows.ts'
import { NoticeLine, useNotice } from './notice.tsx'

const REBIRTH_TEXT =
  'High Novice, base level 1, job level 1, 100 stat points. Skills are cleared (quest skills kept). Worn gear goes to the storage. The next jobs are fixed to your old job line, with no items and no extra wait.'

/**
 * The job change part of Status: one card per change on offer (Rebirth included), each with a checklist and a Start
 * button; while a change runs, a countdown card. Start asks first, in a popup that lists what is taken now.
 */
export function JobChangeCard({ character }: { character: Character }) {
  const data = useGame((store) => store.data)
  const account = useGame((store) => store.state.account)
  const characters = useGame((store) => store.state.characters)
  // Whole minutes are enough for the countdown, so the tab does not redraw on every frame.
  const minute = useGame((store) => Math.floor(store.state.clockMs / 60_000))
  const { send, say } = useNotice()
  const [asking, setAsking] = useState<string | null>(null)
  // Another character on the same tab starts with no question open.
  useEffect(() => setAsking(null), [character.id])
  const state: JobChangeView = { account, characters }
  const job = data.job(character.job)
  const jobLine = `${character.name} · ${job?.displayName ?? character.job} · base level ${character.baseLevel} · job level ${character.jobLevel} / ${job?.maxJobLevel ?? '?'}`
  const nowMs = minute * 60_000
  const change = character.jobChange ?? null
  const lineText = (
    <Text kind="small" tone="muted" style={{ marginHorizontal: 2, marginBottom: 6 }}>
      {jobLine}
    </Text>
  )

  if (change !== null) {
    const target = data.job(change.toJob)?.displayName ?? change.toJob
    const row = jobChangeTable(data).find((candidate) => candidate.toJob === change.toJob)
    const total = row?.waitMs ?? Math.max(1, change.readyAtMs - nowMs)
    const left = Math.max(0, change.readyAtMs - nowMs)
    return (
      <>
        {lineText}
        <View testID="job-change-waiting">
          <Window title="Job change">
            <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
              <CharacterPreview character={character} width={56} height={80} />
              <View style={{ flex: 1 }}>
                <Text kind="heading">{change.toJob === REBIRTH_JOB ? 'Being reborn as a High Novice' : `Becoming a ${target}`}</Text>
                <Text kind="small" tone="muted">Not in a party until it is done</Text>
              </View>
            </View>
            <Text kind="title" tone="info" style={{ textAlign: 'center', marginVertical: 8 }}>{`${waitText(left)} left`}</Text>
            <Gauge kind="exp" value={total - left} max={total} />
            <Text kind="small" tone="muted" style={{ marginTop: 6 }}>{`Done at ${gameTimeText(change.readyAtMs)} (game time; runs while the game is closed)`}</Text>
          </Window>
        </View>
      </>
    )
  }

  const offers = jobChangeRows(character, data, state)
  if (offers.length === 0) return lineText
  // The question goes away with its offer: one that is no longer offered or can no longer be paid is not asked.
  const asked = offers.find((offer) => offer.row.toJob === asking && offer.missing.length === 0)
  if (asking !== null && asked === undefined) setAsking(null)
  const close = (): void => {
    setAsking(null)
    say(null)
  }
  const start = (): void => {
    if (asking !== null && send(startCommand(character.id, asking))) close()
  }
  const startLoss = lossText('Starting the job change', partiesFightRisk(gameStore.getState().state, [character.partyId]))
  return (
    <>
      {lineText}
      {offers.map((offer) => {
        const rebirth = offer.row.toJob === REBIRTH_JOB
        const name = data.job(offer.row.toJob)?.displayName ?? offer.row.toJob
        const missing = missingText(offer, data)
        return (
          <View key={offer.row.toJob} style={{ marginBottom: 6 }} testID={`offer-${offer.row.toJob}`}>
            <Window title={rebirth ? 'Rebirth' : `Job change: ${name}`}>
              <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                <CharacterPreview character={character} width={56} height={80} />
                <View style={{ flex: 1 }}>
                  <Text kind="heading">{rebirth ? 'Rebirth → High Novice' : name}</Text>
                  <Text kind="small" tone="muted">{`from ${job?.displayName ?? character.job} · wait ${waitText(offer.row.waitMs)}`}</Text>
                </View>
              </View>
              {checklist(character, offer, data, state).map((row) => (
                <View key={row.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 34, borderBottomWidth: 1, borderBottomColor: colors.line }}>
                  <View style={{ width: 28, alignItems: 'center' }}>
                    {row.itemId !== undefined ? <ItemIcon itemId={row.itemId} name={row.label} scale={1} /> : <Text kind="heading" tone={row.ok ? 'good' : 'bad'}>{row.ok ? '✓' : '✗'}</Text>}
                  </View>
                  <Text kind="body" style={{ flex: 1 }}>{row.label}</Text>
                  <Text kind="number" tone={row.ok ? 'good' : 'bad'}>{`${row.have} / ${row.need}`}</Text>
                </View>
              ))}
              {missing === null ? null : <Text kind="small" tone="bad" style={{ marginTop: 6 }}>{missing}</Text>}
              {rebirth ? <Text kind="small" style={{ marginTop: 6 }}>{`After the wait: ${REBIRTH_TEXT}`}</Text> : null}
              <Button
                label={rebirth ? `Start Rebirth (${waitText(offer.row.waitMs)})` : 'Start job change'}
                disabled={offer.missing.length > 0}
                onPress={() => setAsking(offer.row.toJob)}
                testID={`start-${offer.row.toJob}`}
                style={{ marginTop: 8 }}
              />
            </Window>
          </View>
        )
      })}
      <Popup
        visible={asked !== undefined}
        title={asking === REBIRTH_JOB ? 'Start Rebirth?' : `Become a ${data.job(asking ?? '')?.displayName ?? ''}?`}
        onRequestClose={close}
        buttons={[
          { label: 'Cancel', onPress: close },
          { label: `Start (${waitText(asked?.row.waitMs ?? 0)})`, onPress: start }
        ]}
      >
        {asked === undefined ? null : (
          <>
            <Text kind="body">Taken now from the storage and purse:</Text>
            {asked.row.items.map((item) => (
              <Text key={item.itemId} kind="body">{`• ${item.amount} × ${data.item(item.itemId)?.name ?? item.itemId}`}</Text>
            ))}
            {asked.row.zeny > 0 ? <Text kind="body">{`• ${asked.row.zeny.toLocaleString('en-US')} zeny`}</Text> : null}
            {asked.row.items.length === 0 && asked.row.zeny === 0 ? <Text kind="body">• nothing</Text> : null}
            <Text kind="body" style={{ marginTop: 6 }}>{`The wait is ${waitText(asked.row.waitMs)}. ${character.name} leaves the party until it is done and cannot fight.`}</Text>
            {startLoss === '' || asked.row.waitMs <= 0 || !tuning.jobChangeAwayDuringWait ? null : <Text kind="body" tone="bad" style={{ marginTop: 6 }}>{startLoss}</Text>}
            <NoticeLine />
          </>
        )}
      </Popup>
    </>
  )
}
