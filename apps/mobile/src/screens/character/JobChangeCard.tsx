import { useEffect, useState } from 'react'
import { View } from 'react-native'
import { cityAccessProblem, jobChangeRows, jobChangeTable, jobGuild, placeOf, REBIRTH_JOB, tuning, type Character, type JobChangeView } from '@ro-idle/game-core'
import { mapDisplayName } from '../../data/map-names.ts'
import { gameStore, useGame } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { Gauge } from '../../ui/Gauge.tsx'
import { ItemIcon } from '../../ui/ItemIcon.tsx'
import { Popup } from '../../ui/Popup.tsx'
import { Text } from '../../ui/Text.tsx'
import { Window } from '../../ui/Window.tsx'
import { colors } from '../../ui/theme.ts'
import { CharacterPreview } from './CharacterCard.tsx'
import { checklist, gameTimeText, itemHint, jobChoices, missingText, startCommand, waitText } from './job-change-view.ts'
import { lossText, partiesFightRisk } from '../party/party-rows.ts'
import { useGoHere } from '../map/use-go-here.tsx'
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
  const party = useGame((store) => character.partyId === null ? undefined : store.state.parties[character.partyId])
  // Whole minutes are enough for the countdown, so the tab does not redraw on every frame.
  const minute = useGame((store) => Math.floor(store.state.clockMs / 60_000))
  const { send, say } = useNotice()
  const goHere = useGoHere()
  const [asking, setAsking] = useState<string | null>(null)
  // Another character on the same tab starts with no question open.
  useEffect(() => setAsking(null), [character.id])
  const clearGoHere = goHere.clear
  useEffect(() => clearGoHere(), [character.id])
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
  // Owner's start of the game (2026-11-30): a chosen job shows only its own card, with where to get each item.
  const goal = character.jobGoal ?? null
  const goalOffer = goal === null ? undefined : offers.find((offer) => offer.row.toJob === goal)
  const shown = goalOffer === undefined ? offers : [goalOffer]
  const from = party === undefined ? undefined : placeOf(party, gameStore.getState().state.clockMs)
  const chooseProblem = cityAccessProblem(data, party, character)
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
      {goHere.popup}
      {goHere.error === null ? null : <Text kind="small" tone="bad" style={{ marginBottom: 6 }}>{goHere.error}</Text>}
      {goalOffer !== undefined ? null : (
        <View style={{ marginBottom: 6 }} testID="choose-job">
          <Window title="Choose a job">
            <Text kind="small" tone="muted">{`Choosing sends ${party?.name ?? 'the party'} to the town of the job's guild at once, for free. Then meet the checklist and start the change there.`}</Text>
            {chooseProblem === null ? null : <Text kind="small" tone="muted">{chooseProblem}</Text>}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
              {jobChoices(character, data, mapDisplayName).map((choice) => (
                <Button
                  key={choice.toJob}
                  label={`${choice.name} · ${choice.townName}`}
                  disabled={chooseProblem !== null}
                  onPress={() => send({ kind: 'chooseJob', characterId: character.id, toJob: choice.toJob })}
                  testID={`choose-${choice.toJob}`}
                />
              ))}
            </View>
            <NoticeLine />
          </Window>
        </View>
      )}
      {shown.map((offer) => {
        const rebirth = offer.row.toJob === REBIRTH_JOB
        const name = data.job(offer.row.toJob)?.displayName ?? offer.row.toJob
        const missing = missingText(offer, data)
        const guild = jobGuild(offer.row.toJob, data)
        const chosen = offer === goalOffer
        return (
          <View key={offer.row.toJob} style={{ marginBottom: 6 }} testID={`offer-${offer.row.toJob}`}>
            <Window title={rebirth ? 'Rebirth' : `Job change: ${name}`}>
              <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                <CharacterPreview character={character} width={56} height={80} />
                <View style={{ flex: 1 }}>
                  <Text kind="heading">{rebirth ? 'Rebirth → High Novice' : name}</Text>
                  <Text kind="small" tone="muted">{`from ${job?.displayName ?? character.job} · wait ${waitText(offer.row.waitMs)}`}</Text>
                  {guild === undefined ? null : <Text kind="small" tone={chosen ? 'good' : 'muted'}>{`${chosen ? 'Your goal · ' : ''}guild in ${mapDisplayName(guild.town)}`}</Text>}
                </View>
              </View>
              {checklist(character, offer, data, state).map((row) => {
                const hint = (chosen || offer.row.source === 'chosen') && row.itemId !== undefined && !row.ok ? itemHint(data, row.itemId, from, mapDisplayName) : null
                return (
                  <View key={row.key} style={{ borderBottomWidth: 1, borderBottomColor: colors.line, paddingBottom: hint === null ? 0 : 4 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 34 }}>
                      <View style={{ width: 28, alignItems: 'center' }}>
                        {row.itemId !== undefined ? <ItemIcon itemId={row.itemId} name={row.label} scale={1} /> : <Text kind="heading" tone={row.ok ? 'good' : 'bad'}>{row.ok ? '✓' : '✗'}</Text>}
                      </View>
                      <Text kind="body" style={{ flex: 1 }}>{row.label}</Text>
                      <Text kind="number" tone={row.ok ? 'good' : 'bad'}>{`${row.have} / ${row.need}`}</Text>
                    </View>
                    {hint === null ? null : (
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingLeft: 34 }} testID={`hint-${row.itemId}`}>
                        {hint.training === null ? null : <Text kind="small" tone="muted">{hint.training}</Text>}
                        {hint.farm.map((spot) => (
                          <Button
                            key={spot.map}
                            label={`Farm ${spot.name} (${spot.chance})`}
                            disabled={party === undefined}
                            onPress={() => party !== undefined && goHere.go(party.id, spot.map, spot.name)}
                            testID={`farm-${row.itemId}-${spot.map}`}
                          />
                        ))}
                        {hint.shops.length === 0 ? null : <Text kind="small" tone="muted">{`Sold in ${hint.shops.slice(0, 3).join(', ')}`}</Text>}
                        {hint.farm.length === 0 && hint.shops.length === 0 ? <Text kind="small" tone="muted">No monster or shop the party can reach has it.</Text> : null}
                      </View>
                    )}
                  </View>
                )
              })}
              {missing === null ? null : <Text kind="small" tone="bad" style={{ marginTop: 6 }}>{missing}</Text>}
              {chosen ? (
                <View>
                  <Button label="Choose another job" disabled={chooseProblem !== null} onPress={() => send({ kind: 'chooseJob', characterId: character.id, toJob: null })} testID="choose-again" style={{ marginTop: 8 }} />
                  {chooseProblem === null ? null : <Text kind="small" tone="muted">{chooseProblem}</Text>}
                </View>
              ) : null}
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
