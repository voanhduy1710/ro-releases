import { View } from 'react-native'
import { Text } from './Text.tsx'
import type { ReactNode } from 'react'

/** Drawn from the owner's RO reference; no client art is packaged. */
export function TitleBar({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <View style={{ height: 34, flexDirection: 'row', alignItems: 'center', paddingLeft: 7, borderBottomWidth: 1, borderColor: '#7e94bb', overflow: 'hidden', backgroundColor: '#cbd8eb' }}>
      {['#7189b2', '#a4b9d7', '#d9e6f5', '#a5b9d7', '#ceddef', '#eef3fa'].map((color, i) => (
        <View key={color} pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: i * 5, height: 5, backgroundColor: color }} />
      ))}
      <View style={{ width: 9, height: 9, borderRadius: 5, borderWidth: 1, borderColor: '#4f6998', backgroundColor: '#a9c6ef', marginRight: 5 }} />
      <Text kind="title" style={{ position: 'relative', color: '#172e51', flex: 1 }} numberOfLines={1}>{title}</Text>
      {children ?? <View style={{ width: 9, height: 9, borderRadius: 5, borderWidth: 1, borderColor: '#4f6998', backgroundColor: '#a9c6ef', marginRight: 7 }} />}
    </View>
  )
}
