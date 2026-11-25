import type { Character } from '@ro-idle/game-core'
import { useMemo } from 'react'
import { View } from 'react-native'
import { gameStore, useGame } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { ListRow } from '../../ui/ListRow.tsx'
import { Text } from '../../ui/Text.tsx'
import { Window } from '../../ui/Window.tsx'
import { FactLine } from '../storage/refine-parts.tsx'
import { foodText, intimacyText, itemName, owned, petOwner, petsOf, stopText, tameChoices } from './companion-view.ts'
import { useNotice } from './notice.tsx'

/**
 * Pet (stage 6 Task 4b): the pet out with this character — intimacy, hunger, food, accessory — and the account's
 * other pets to take out; under it, taming: the orders waiting for a fight and the monsters whose taming item the
 * storage holds. Feeding is the engine's (automatic); nothing here feeds.
 */
export function PetWindow({ character }: { character: Character }) {
  const { send } = useNotice()
  const data = useGame((store) => store.data)
  const pets = useGame((store) => store.state.account.pets)
  const orders = useGame((store) => store.state.account.tameOrders)
  const stacks = useGame((store) => store.state.account.storage.stacks)
  const characters = useGame((store) => store.state.characters)
  const state = gameStore.getState().state
  const all = useMemo(() => petsOf(gameStore.getState().state), [pets, characters])
  const tames = useMemo(() => tameChoices(gameStore.getState().state, data), [orders, stacks, data])
  const pet = character.petId === null || character.petId === undefined ? undefined : pets?.[character.petId]
  const row = pet === undefined ? undefined : data.pet(pet.mobId)
  const others = all.filter((one) => one.id !== pet?.id)

  return (
    <Window title="Pet">
      {pet === undefined ? (
        <Text tone="muted">{`${character.name} has no pet out.`}</Text>
      ) : (
        <View testID="pet-out">
          <Text kind="heading">{`${pet.name} (${data.mob(pet.mobId)?.name ?? `monster ${pet.mobId}`})`}</Text>
          <FactLine label="Intimacy" value={intimacyText(pet.intimacy)} />
          <FactLine label="Hunger" value={`${pet.hunger} / 100`} />
          <FactLine label="Food" value={foodText(state, data, row?.foodItemId ?? null)} />
          <FactLine
            label="Accessory"
            value={row?.equipItemId == null ? 'none for this pet' : pet.accessory ? `wears ${itemName(data, row.equipItemId)}` : `${itemName(data, row.equipItemId)} ×${owned(state, row.equipItemId)} in storage`}
          />
          {stopText(pet.upkeepStopped) !== null ? (
            <Text kind="small" tone="bad">
              {stopText(pet.upkeepStopped)}
            </Text>
          ) : null}
          <View style={{ flexDirection: 'row', gap: 6, marginTop: 6 }}>
            {row?.equipItemId != null && !pet.accessory ? (
              <Button label="Put on accessory" onPress={() => send({ kind: 'equipPetAccessory', petId: pet.id })} style={{ flex: 1 }} testID="pet-accessory" />
            ) : null}
            <Button label="Back in egg" onPress={() => send({ kind: 'assignPet', characterId: character.id, petId: null })} style={{ flex: 1 }} testID="pet-egg" />
          </View>
        </View>
      )}

      {others.length > 0 ? (
        <>
          <Text kind="label" tone="muted" style={{ marginTop: 8 }}>
            Other pets
          </Text>
          {others.map((one, index) => {
            const with_ = petOwner(state, one.id)
            return (
              <ListRow
                key={one.id}
                title={`${one.name} (${data.mob(one.mobId)?.name ?? `monster ${one.mobId}`})`}
                subtitle={`${with_ === null ? 'in its egg' : `out with ${with_.name}`} · intimacy ${one.intimacy}`}
                rightIsAction
                right={<Button label="Take out" minWidth={80} onPress={() => send({ kind: 'assignPet', characterId: character.id, petId: one.id })} testID={`pet-take-${one.id}`} />}
                last={index === others.length - 1}
              />
            )
          })}
        </>
      ) : null}

      <Text kind="label" tone="muted" style={{ marginTop: 8 }}>
        Taming
      </Text>
      <Text kind="small" tone="muted">
        A taming item set aside is used when the character's party next fights that monster.
      </Text>
      {(orders ?? []).map((order) => (
        <ListRow
          key={order.mobId}
          title={`${data.mob(order.mobId)?.name ?? `monster ${order.mobId}`}: waiting`}
          subtitle={`for ${characters[order.characterId]?.name ?? order.characterId}'s party`}
          rightIsAction
          right={<Button label="Cancel" minWidth={72} onPress={() => send({ kind: 'cancelTame', mobId: order.mobId })} testID={`tame-cancel-${order.mobId}`} />}
        />
      ))}
      {tames.length === 0 ? (
        <Text kind="small" tone="muted">
          The storage holds no taming item. They drop from monsters.
        </Text>
      ) : (
        tames.map((one, index) => (
          <ListRow
            key={one.mobId}
            title={one.name}
            subtitle={`${one.itemName} ×${one.amount} · ${one.chanceText}`}
            rightIsAction
            right={<Button label="Tame" minWidth={72} onPress={() => send({ kind: 'orderTame', characterId: character.id, mobId: one.mobId })} testID={`tame-${one.mobId}`} />}
            last={index === tames.length - 1}
          />
        ))
      )}
    </Window>
  )
}
