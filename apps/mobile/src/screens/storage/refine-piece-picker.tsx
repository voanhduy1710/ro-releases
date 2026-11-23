import { View } from 'react-native'
import { ItemIcon } from '../../ui/ItemIcon.tsx'
import { ListRow } from '../../ui/ListRow.tsx'
import { Text } from '../../ui/Text.tsx'
import { Window } from '../../ui/Window.tsx'
import type { PieceChoice } from './refine-view.ts'

interface Props {
  title: string
  choices: readonly PieceChoice[]
  /** Said when the list is empty. */
  emptyText: string
  onPick: (pieceId: string) => void
}

/** A flat list of storage pieces to choose from (the Refine and Cards screens opened without a piece). */
export function PiecePicker({ title, choices, emptyText, onPick }: Props) {
  return (
    <Window title={title}>
      {choices.length === 0 ? (
        <View style={{ paddingVertical: 8 }}>
          <Text tone="muted">{emptyText}</Text>
        </View>
      ) : (
        choices.map((one, index) => (
          <ListRow
            key={one.pieceId}
            testID={`pick-${one.pieceId}`}
            title={one.label}
            subtitle={one.subtitle}
            left={<ItemIcon itemId={one.itemId} name={one.label} />}
            onPress={() => onPick(one.pieceId)}
            last={index === choices.length - 1}
          />
        ))
      )}
    </Window>
  )
}
