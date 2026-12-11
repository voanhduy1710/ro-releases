import { useEffect, useMemo, useState } from 'react'
import { Pressable, View } from 'react-native'
import { cityAccessProblem, jobChangeRows, jobChangeTable, jobGuild, placeOf, REBIRTH_JOB, tuning, type Character, type JobChangeView } from '@ro-idle/game-core'
import { mapPlaceName } from '../../data/map-names.ts'
import { gameStore, useGame } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { ChipTag, type TagTone } from '../../ui/Chip.tsx'
import { Gauge } from '../../ui/Gauge.tsx'
import { ItemIcon } from '../../ui/ItemIcon.tsx'
import { Popup } from '../../ui/Popup.tsx'
import { Text } from '../../ui/Text.tsx'
import { Window } from '../../ui/Window.tsx'
import { colors, minTouch, spacing } from '../../ui/theme.ts'
import { CharacterPreview } from './CharacterCard.tsx'
import { checklist, doneText, gameTimeText, itemHint, jobChoices, missingText, startCommand, waitText } from './job-change-view.ts'
import { lossText, partiesFightRisk } from '../party/party-rows.ts'
import { difficultyText, type Difficulty } from '../map/map-rows.ts'
import { useGoHere } from '../map/use-go-here.tsx'
import { NoticeLine, useNotice } from './notice.tsx'

const difficultyTone: Record<Difficulty, TagTone> = { easy: 'good', fair: 'info', hard: 'warn', deadly: 'bad' }

const REBIRTH_TEXT =
  'High Novice, base level 1, job level 1, 100 stat points. Skills are cleared (quest skills kept). Worn gear goes to the storage. The next jobs are fixed to your old job line, with no items and no extra wait.'

/**
 * The job change part of Status: one card per change on offer (Rebirth included), each with a checklist and a Start
 * button; while a change runs, a countdown card. Start asks first, in a popup that lists what is taken now.
 */
export function JobChangeCard({ character }: { character: Character }) {
  const data = useGame((store) => store.data)
  const account = useGame((store) => store.state.account)
  // Narrow subscriptions (F6): the card must not redraw on every combat tick.
  const partyId = useGame((store) => character.partyId === null ? undefined : store.state.parties[character.partyId]?.id)
  const partyName = useGame((store) => character.partyId === null ? undefined : store.state.parties[character.partyId]?.name)
  const leaderId = useGame((store) => character.partyId === null ? undefined : store.state.parties[character.partyId]?.members[0])
  const from = useGame((store) => {
    const p = character.partyId === null ? undefined : store.state.parties[character.partyId]
    return p === undefined ? undefined : placeOf(p, store.state.clockMs)
  })
  const chooseProblem = useGame((store) => cityAccessProblem(store.data, character.partyId === null ? undefined : store.state.parties[character.partyId], character))
  const leaderLevel = useGame((store) => (leaderId === undefined ? undefined : store.state.characters[leaderId]?.baseLevel)) ?? character.baseLevel
  // What the offers read from `characters`: who wears which piece (a worn piece is not handed in).
  const wornKey = useGame((store) => Object.values(store.state.characters).map((c) => `${c.id}:${Object.values(c.equipment).join(',')}`).join(';'))
  const state: JobChangeView = useMemo(() => ({ account, characters: gameStore.getState().state.characters }), [account, wornKey])
  // Whole minutes are enough for the countdown, so the tab does not redraw on every frame.
  const minute = useGame((store) => Math.floor(store.state.clockMs / 60_000))
  const { send, say } = useNotice()
  const goHere = useGoHere()
  const [asking, setAsking] = useState<string | null>(null)
  // The one job line that is open in the card (accordion).
  const [opened, setOpened] = useState<string | null>(null)
  // Another character on the same tab starts with no question open.
  useEffect(() => { setAsking(null); setOpened(null) }, [character.id])
  const clearGoHere = goHere.clear
  useEffect(() => clearGoHere(), [character.id])
  const job = data.job(character.job)
  const jobLine = `${character.name} · ${job?.displayName ?? character.job} · base level ${character.baseLevel} · job level ${character.jobLevel} / ${job?.maxJobLevel ?? '?'}`
  const nowMs = minute * 60_000
  const change = character.jobChange ?? null
  const lineText = (
    <Text kind="small" tone="muted" style={{ marginHorizontal: 2, marginBottom: 6 }}>
      {jobLine}
    </Text>
  )

  const offers = jobChangeRows(character, data, state)
  // Owner's start of the game (2026-11-30): a chosen job shows only its own card, with where to get each item.
  const goal = character.jobGoal ?? null
  const goalOffer = goal === null ? undefined : offers.find((offer) => offer.row.toJob === goal)
  // The unmet item ids whose hints are shown: the goal's card, or the opened line of a chosen-source offer.
  const hintIds: number[] = []
  for (const offer of goalOffer !== undefined ? [goalOffer] : offers.filter((o) => o.row.toJob === opened && o.row.source === 'chosen')) {
    for (const row of checklist(character, offer, data, state)) if (row.itemId !== undefined && !row.ok && !hintIds.includes(row.itemId)) hintIds.push(row.itemId)
  }
  const hintKey = hintIds.join(',')
  const hints = useMemo(() => new Map(hintIds.map((id) => [id, itemHint(data, id, from, mapPlaceName, leaderLevel)])), [data, hintKey, from, leaderLevel])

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

  if (offers.length === 0) return lineText
  // The question goes away with its offer: one that is no longer offered or can no longer be paid is not asked.
  const asked = offers.find((offer) => offer.row.toJob === asking && offer.missing.length === 0)
  if (asking !== null && asked === undefined) setAsking(null)
  const close = (): void => {
    setAsking(null)
    say(null)
  }
  const start = (): void => {
    if (asking !== null && send(startCommand(character.id, asking), `${character.name} starts the job change`)) close()
  }
  const startLoss = lossText('Starting the job change', partiesFightRisk(gameStore.getState().state, [character.partyId]))
  const choosable = new Set(jobChoices(character, data, mapPlaceName).map((choice) => choice.toJob))
  const offerHead = (offer: (typeof offers)[number], chosen: boolean) => {
    const rebirth = offer.row.toJob === REBIRTH_JOB
    const guild = jobGuild(offer.row.toJob, data)
    return (
      <View style={{ flexDirection: 'row', gap: spacing.lg, alignItems: 'center' }}>
        <CharacterPreview character={character} width={56} height={80} />
        <View style={{ flex: 1 }}>
          <Text kind="heading">{rebirth ? 'Rebirth → High Novice' : (data.job(offer.row.toJob)?.displayName ?? offer.row.toJob)}</Text>
          <Text kind="small" tone="muted">{`from ${job?.displayName ?? character.job} · wait ${waitText(offer.row.waitMs)}`}</Text>
          {guild === undefined ? null : <Text kind="small" tone={chosen ? 'good' : 'muted'}>{`${chosen ? 'Your goal · ' : ''}guild in ${mapPlaceName(guild.town)}`}</Text>}
        </View>
      </View>
    )
  }
  const offerBody = (offer: (typeof offers)[number], chosen: boolean) => {
    const rebirth = offer.row.toJob === REBIRTH_JOB
    const missing = missingText(offer, data)
    return (
      <View>
        {checklist(character, offer, data, state).map((row) => {
          const hint = (chosen || offer.row.source === 'chosen') && row.itemId !== undefined && !row.ok ? (hints.get(row.itemId) ?? null) : null
          return (
            <View key={row.key} style={{ borderBottomWidth: 1, borderBottomColor: colors.line, paddingBottom: hint === null ? 0 : spacing.sm }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 34 }}>
                <View style={{ width: 28, alignItems: 'center' }}>
                  {row.itemId !== undefined ? <ItemIcon itemId={row.itemId} name={row.label} scale={1} /> : <Text kind="heading" tone={row.ok ? 'good' : 'bad'}>{row.ok ? '✓' : '✗'}</Text>}
                </View>
                <Text kind="body" style={{ flex: 1 }}>{row.label}</Text>
                <Text kind="number" tone={row.ok ? 'good' : 'bad'}>{`${row.have} / ${row.need}`}</Text>
              </View>
              {hint === null ? null : (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, paddingLeft: 34, alignItems: 'center' }} testID={`hint-${row.itemId}`}>
                  {hint.training === null ? null : <Text kind="small" tone="muted">{hint.training}</Text>}
                  {hint.farm.map((spot) => (
                    <View key={spot.map} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                      <Button
                        label={`Farm ${spot.name} (${spot.chance})`}
                        accessibilityLabel={`Farm ${spot.name} (${spot.chance})${spot.difficulty === null ? '' : ` · ${difficultyText[spot.difficulty]}`}`}
                        disabled={partyId === undefined}
                        onPress={() => partyId !== undefined && goHere.go(partyId, spot.map, spot.name)}
                        testID={`farm-${row.itemId}-${spot.map}`}
                      />
                      {spot.difficulty === null ? null : <ChipTag text={difficultyText[spot.difficulty]} tone={difficultyTone[spot.difficulty]} />}
                    </View>
                  ))}
                  {hint.shops.length === 0 ? null : <Text kind="small" tone="muted">{`Sold in ${hint.shops.slice(0, 3).join(', ')}`}</Text>}
                  {hint.farm.length === 0 && hint.shops.length === 0 ? <Text kind="small" tone="muted">No monster or shop the party can reach has it.</Text> : null}
                </View>
              )}
            </View>
          )
        })}
        {missing === null ? null : <Text kind="small" tone="bad" style={{ marginTop: spacing.md }}>{missing}</Text>}
        {chosen ? (
          <View>
            <Button label="Choose another job" disabled={chooseProblem !== null} onPress={() => { setOpened(null); send({ kind: 'chooseJob', characterId: character.id, toJob: null }) }} testID="choose-again" style={{ marginTop: spacing.md }} />
            {chooseProblem === null ? null : <Text kind="small" tone="muted">{chooseProblem}</Text>}
          </View>
        ) : choosable.has(offer.row.toJob) ? (
          <Button
            label={`Choose ${data.job(offer.row.toJob)?.displayName ?? offer.row.toJob}`}
            disabled={chooseProblem !== null}
            onPress={() => send({ kind: 'chooseJob', characterId: character.id, toJob: offer.row.toJob })}
            testID={`choose-${offer.row.toJob}`}
            style={{ marginTop: spacing.md }}
          />
        ) : null}
        {rebirth ? <Text kind="small" style={{ marginTop: spacing.md }}>{`After the wait: ${REBIRTH_TEXT}`}</Text> : null}
        <Button
          label={rebirth ? `Start Rebirth (${waitText(offer.row.waitMs)})` : 'Start job change'}
          disabled={offer.missing.length > 0}
          onPress={() => setAsking(offer.row.toJob)}
          testID={`start-${offer.row.toJob}`}
          style={{ marginTop: spacing.md, marginBottom: spacing.md }}
        />
      </View>
    )
  }
  return (
    <>
      {lineText}
      {goHere.popup}
      {goHere.error === null ? null : <Text kind="small" tone="bad" style={{ marginBottom: 6 }}>{goHere.error}</Text>}
      {goalOffer !== undefined ? (
        <View style={{ marginBottom: spacing.md }} testID={`offer-${goalOffer.row.toJob}`}>
          <Window title={goalOffer.row.toJob === REBIRTH_JOB ? 'Rebirth' : `Job change: ${data.job(goalOffer.row.toJob)?.displayName ?? goalOffer.row.toJob}`}>
            {offerHead(goalOffer, true)}
            {offerBody(goalOffer, true)}
          </Window>
        </View>
      ) : (
        <View style={{ marginBottom: spacing.md }} testID="choose-job">
          <Window title="Choose a job">
            <Text kind="small" tone="muted">{`Choosing sends ${partyName ?? 'the party'} to the town of the job's guild at once, for free. Then meet the checklist and start the change there.`}</Text>
            {chooseProblem === null ? null : <Text kind="small" tone="muted">{chooseProblem}</Text>}
            {offers.map((offer) => {
              const toJob = offer.row.toJob
              const guild = jobGuild(toJob, data)
              const name = toJob === REBIRTH_JOB ? 'Rebirth' : (data.job(toJob)?.displayName ?? toJob)
              const done = doneText(checklist(character, offer, data, state))
              const isOpen = opened === toJob
              return (
                <View key={toJob} style={{ borderTopWidth: 1, borderTopColor: colors.line, marginTop: spacing.md }} testID={`offer-${toJob}`}>
                  <Pressable
                    testID={`job-line-${toJob}`}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: isOpen }}
                    aria-expanded={isOpen}
                    onPress={() => setOpened(isOpen ? null : toJob)}
                    style={{ minHeight: minTouch, flexDirection: 'row', alignItems: 'center', gap: spacing.md }}
                  >
                    <Text kind="heading" style={{ width: spacing.xl }}>{isOpen ? '▾' : '▸'}</Text>
                    <Text kind="body" style={{ flex: 1 }}>{guild === undefined ? `${name} · ${done}` : `${name} · ${mapPlaceName(guild.town)} · ${done}`}</Text>
                  </Pressable>
                  {isOpen ? offerBody(offer, false) : null}
                </View>
              )
            })}
            <NoticeLine />
          </Window>
        </View>
      )}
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
            <Text kind="body" style={{ marginTop: 6 }}>{partyId === undefined
              ? `The wait is ${waitText(asked.row.waitMs)}. ${character.name} cannot fight until it is done.`
              : `The wait is ${waitText(asked.row.waitMs)}. ${character.name} leaves the fight until it is done and then rejoins ${partyName?.trim() ? partyName : 'Party'} if there is room.`}</Text>
            {startLoss === '' || asked.row.waitMs <= 0 || !tuning.jobChangeAwayDuringWait ? null : <Text kind="body" tone="bad" style={{ marginTop: 6 }}>{startLoss}</Text>}
            <NoticeLine />
          </>
        )}
      </Popup>
    </>
  )
}
