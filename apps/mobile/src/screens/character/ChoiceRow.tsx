import { View } from 'react-native'
import { Button } from '../../ui/Button.tsx'
import { Text } from '../../ui/Text.tsx'

interface Props<K extends string | number> {
  /** What is being chosen, in a few words. */
  title: string
  options: readonly { key: K; label: string }[]
  value: K | null
  onChange: (key: K) => void
  /** Said under the buttons when `options` is empty. */
  emptyText?: string
}

/** A question with its answers as a wrapping row of buttons, the chosen one pressed in. */
export function ChoiceRow<K extends string | number>({ title, options, value, onChange, emptyText }: Props<K>) {
  return (
    <View style={{ marginBottom: 8 }}>
      <Text kind="label" tone="muted" style={{ marginBottom: 2 }}>
        {title}
      </Text>
      {options.length === 0 ? (
        <Text kind="small" tone="muted">
          {emptyText ?? 'Nothing to choose from.'}
        </Text>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
          {options.map((option) => (
            <Button key={option.key} label={option.label} minWidth={64} selected={option.key === value} onPress={() => onChange(option.key)} />
          ))}
        </View>
      )}
    </View>
  )
}
