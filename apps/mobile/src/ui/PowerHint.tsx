import { powerColour } from '@ro-idle/game-core'
import { Text } from './Text.tsx'

export function PowerHint({ power, recommended }: { power: number; recommended?: number }) {
  const colour = recommended === undefined ? null : powerColour(power, recommended)
  return <Text kind="small" style={{ color: colour === 'yellow' ? '#956900' : colour === 'red' ? '#a02626' : colour === 'green' ? '#0d6b1d' : '#34465c' }}>
    {recommended === undefined ? `Power ${power}` : `Recommended power ${recommended} · party ${power}`} · hint only
  </Text>
}
