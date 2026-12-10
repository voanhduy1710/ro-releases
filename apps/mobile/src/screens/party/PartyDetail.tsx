import { placeOf } from '@ro-idle/game-core'
import { SavedPartiesPanel } from './SavedPartiesPanel.tsx'
import { useCallback, useEffect, useState } from 'react'
import { View } from 'react-native'
import { getGameData } from '../../data/game-data.ts'
import { mapPlaceName } from '../../data/map-names.ts'
import { gameStore, useGame } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { ListRow } from '../../ui/ListRow.tsx'
import { Popup } from '../../ui/Popup.tsx'
import { Text } from '../../ui/Text.tsx'
import { TextField } from '../../ui/TextField.tsx'
import { Window } from '../../ui/Window.tsx'
import { bannerOf } from '../fight/banner-text.ts'
import { MemberPicker } from './MemberPicker.tsx'
import { useMoveConfirm } from './MoveConfirm.tsx'
import { TownButton } from '../travel/TownButton.tsx'
import { MapSheet } from '../map/MapSheet.tsx'
import { PartyRestock } from './PartyRestock.tsx'
import { characterLine, expRateText, holdOf, holdText, lossText, partiesFightRisk, partyExpPerHour, partyHasRoom } from './party-rows.ts'
import { NoteLine, useSend } from './use-send.tsx'

const data = getGameData()

interface Props {
  partyId: string
  onBack: () => void
}

/** One member line: name, job and level, and the button that takes it out of the party. */
function MemberLine({ characterId, last, onRemove }: { characterId: string; last: boolean; onRemove: () => void }) {
  const character = useGame((store) => store.state.characters[characterId])
  if (character === undefined) return null
  return (
    <ListRow
      title={character.name}
      subtitle={characterLine(character, data)}
      last={last}
      rightIsAction
      right={<Button label="Remove" onPress={onRemove} minWidth={80} testID={`remove-${characterId}`} />}
    />
  )
}

/**
 * Stage 4 Task 9: one party's page - its name (rename), where it farms (readable name + code) and what it is doing,
 * the hold with Resume, the Kafra switch, exp per hour and wipe streak, its members (remove, add from the roster),
 * and Disband. Every change is a command; this page decides nothing.
 */
export function PartyDetail({ partyId, onBack }: Props) {
  const party = useGame((store) => store.state.parties[partyId])
  const clockMs = useGame((store) => store.state.clockMs)
  const watched = useGame((store) => store.watchPartyId === partyId)
  const [name, setName] = useState(party?.name ?? '')
  const [picking, setPicking] = useState(false)
  const [disbanding, setDisbanding] = useState(false)
  // Task 3.3: Choose map opens the map sheet for this party; the watched party stays as it is.
  const [choosingMap, setChoosingMap] = useState(false)
  const closeMap = useCallback(() => setChoosingMap(false), [])
  const { note, send } = useSend()
  const move = useMoveConfirm()
  const currentName = party?.name
  // A rename elsewhere (or a different party) puts the new name in the box.
  useEffect(() => setName(currentName ?? ''), [currentName])
  // The party went away (disbanded): back to the list.
  const gone = party === undefined
  useEffect(() => {
    if (gone) onBack()
  }, [gone, onBack])
  if (party === undefined) return null

  const held = holdOf(party)
  const banner = bannerOf({ party, clockMs, mapName: mapPlaceName, missingShare: 0 })
  const members = party.members
  const disbandLoss = lossText(`Disbanding ${party.name}`, partiesFightRisk(gameStore.getState().state, [party.id]))
  return (
    <View style={{ gap: 8 }}>
      <Window title={party.name} onClose={onBack}>
        <View style={{ gap: 2 }}>
          <Text>{party.targetMap === null ? 'No map chosen yet' : `Farms ${mapPlaceName(party.targetMap)}`}</Text>
          <Text kind="small" tone="muted">
            At {mapPlaceName(placeOf(party, clockMs))} · home town {mapPlaceName(party.town)}
          </Text>
          <Text kind="heading">
            {banner.title}
            {banner.detail === '' ? '' : ` · ${banner.detail}`}
          </Text>
          {held !== null ? <Text tone="bad">{holdText(held)}</Text> : null}
          <Text kind="small" tone="muted">
            {expRateText(partyExpPerHour(party))} · wipes in a row: {party.wipeStreak}
          </Text>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
          {held !== null ? <Button label="Resume" onPress={() => send({ kind: 'resumeParty', partyId }, `${party.name} sets out again.`)} testID="resume" /> : null}
          <TownButton partyId={partyId} testID="party-town" />
          <Button label="Choose map" onPress={() => setChoosingMap(true)} testID="choose-map" />
          <Button label={watched ? 'Watched' : 'Watch'} selected={watched} disabled={watched} onPress={() => gameStore.getState().watch(partyId)} testID="watch" />
          <Button
            label={`Kafra: ${party.useKafra ? 'on' : 'off'}`}
            selected={party.useKafra}
            onPress={() => send({ kind: 'setPartyOptions', partyId, useKafra: !party.useKafra })}
            testID="kafra"
          />
        </View>
        <Text kind="small" tone="muted" style={{ marginTop: 4 }}>
          With Kafra on, trips may take Kafra teleports when the purse can pay the whole way (every member pays).
        </Text>
        <NoteLine note={note} />
      </Window>

      <Window title={`Members (${members.length} / 12)`}>
        {members.length === 0 ? <Text tone="muted">No member: the party does nothing until someone joins.</Text> : null}
        {members.map((id, index) => (
          <MemberLine key={id} characterId={id} last={index === members.length - 1} onRemove={() => move.ask(id, null, () => send({ kind: 'assignToParty', characterId: id, partyId: null }))} />
        ))}
        <Button label="Add member" disabled={!partyHasRoom(party)} onPress={() => setPicking(true)} style={{ marginTop: 6 }} testID="add-member" />
        <Text kind="small" tone="muted" style={{ marginTop: 4 }}>
          Moving a character out of a party in a fight loses that fight: the members still standing die and pay the death penalty. So does sending the party to another map or home, or starting or calling off a boss hunt, during a fight. A character who joins during a fight fights from the next one.
        </Text>
      </Window>

      <PartyRestock members={members} />
      <SavedPartiesPanel partyId={partyId} />

      <Window title="Name">
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <View style={{ flex: 1 }}>
            <TextField value={name} onChangeText={setName} accessibilityLabel="Party name" testID="party-name" />
          </View>
          <Button
            label="Rename"
            disabled={name.trim() === '' || name.trim() === party.name}
            onPress={() => send({ kind: 'renameParty', partyId, name: name.trim() })}
            testID="rename"
          />
        </View>
        <Button label="Disband party" onPress={() => setDisbanding(true)} style={{ marginTop: 8 }} testID="disband" />
      </Window>

      <MemberPicker partyId={partyId} visible={picking} onClose={() => setPicking(false)} />
      <MapSheet visible={choosingMap} partyId={partyId} onClose={closeMap} />
      {move.popup}
      <Popup
        visible={disbanding}
        title="Disband party?"
        onRequestClose={() => setDisbanding(false)}
        buttons={[
          { label: 'Cancel', onPress: () => setDisbanding(false) },
          {
            label: 'Disband',
            onPress: () => {
              setDisbanding(false)
              send({ kind: 'disbandParty', partyId })
            }
          }
        ]}
      >
        <Text>{`${party.name} is removed; its members are left without a party.${disbandLoss === '' ? '' : ` ${disbandLoss}`}`}</Text>
      </Popup>
    </View>
  )
}
