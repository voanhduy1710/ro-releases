import { memo } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { SpriteView } from '../../render/SpriteView.tsx'
import { Text } from '../../ui/Text.tsx'
import { colors, radius, spacing } from '../../ui/theme.ts'
import { monsterSheetOf } from '../fight/sheets.ts'
import { difficultyText, tripText, type Difficulty, type MapRow } from './map-rows.ts'

/** Same tones as a Chip tag: easy good, fair info, hard warn, deadly bad. */
const tagTone = {
  easy: { bg: colors.goodBg, fg: colors.good },
  fair: { bg: colors.infoBg, fg: colors.link },
  hard: { bg: colors.warnBg, fg: colors.warn },
  deadly: { bg: colors.badBg, fg: colors.bad }
} as const satisfies Record<Difficulty, { bg: string; fg: string }>

/** How many monster figures a row shows. */
const SPRITES = 3
const SPRITE_W = 40
const ROW_H = 76

interface Props {
  row: MapRow
  /** The party is farming this map now. */
  current: boolean
  onPress: (map: string) => void
  partyId?: string
}

/** The distance words: `2 maps · 4 min`, `here`, or `no route yet`. */
function distanceText(row: MapRow): string {
  if (!row.reachable) return 'no route yet'
  if (row.hops === 0) return 'here'
  return `${row.hops} ${row.hops === 1 ? 'map' : 'maps'} · ${tripText(row.travelMs ?? 0)}`
}

/** One map in the list: up to three monsters, the place name, how far, the level range and one difficulty tag. Grey when no route. */
export const MapRowItem = memo(function MapRowItem({ row, current, onPress }: Props) {
  const levels = row.levelMax === 0 ? '' : row.levelMin === row.levelMax ? ` · Lv ${row.levelMin}` : ` · Lv ${row.levelMin}-${row.levelMax}`
  const tone = row.difficulty === null ? null : tagTone[row.difficulty]
  return (
    <Pressable onPress={() => onPress(row.map)} accessibilityRole="button" style={[styles.row, !row.reachable && { opacity: 0.55 }]}>
      <View style={styles.sprites}>
        {row.monsters.slice(0, SPRITES).map((monster) => (
          <SpriteView key={monster.id} sheet={monsterSheetOf(monster.aegisName)} label={monster.name} group="idle" facing={0} startedAtMs={0} width={SPRITE_W} height={ROW_H - spacing.md * 2} />
        ))}
      </View>
      <View style={styles.text}>
        <Text kind="heading" numberOfLines={1}>{row.name}</Text>
        <Text kind="small" tone={row.reachable ? 'muted' : 'bad'} numberOfLines={1}>{distanceText(row)}{levels}</Text>
      </View>
      <View style={styles.side}>
        {tone !== null && row.difficulty !== null ? (
          <View style={[styles.tag, { backgroundColor: tone.bg }]}>
            <Text kind="small" style={{ color: tone.fg }} numberOfLines={1}>{difficultyText[row.difficulty]}</Text>
          </View>
        ) : null}
        {current ? <Text kind="small" tone="good">farming here</Text> : null}
      </View>
    </Pressable>
  )
})

const styles = StyleSheet.create({
  row: { minHeight: ROW_H, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md, paddingHorizontal: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.line },
  sprites: { flexDirection: 'row', width: SPRITE_W * SPRITES, height: ROW_H - spacing.md * 2 },
  text: { flex: 1, gap: spacing.sm },
  side: { alignItems: 'flex-end', gap: spacing.sm },
  tag: { paddingHorizontal: spacing.md, borderRadius: radius.chip }
})
