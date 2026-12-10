import { memo } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { SpriteView } from '../../render/SpriteView.tsx'
import { Text } from '../../ui/Text.tsx'
import { ChipTag, type TagTone } from '../../ui/Chip.tsx'
import { colors, spacing } from '../../ui/theme.ts'
import { monsterSheetOf } from '../fight/sheets.ts'
import { difficultyText, tripText, type Difficulty, type MapRow } from './map-rows.ts'

const tagTone = { easy: 'good', fair: 'info', hard: 'warn', deadly: 'bad' } as const satisfies Record<Difficulty, TagTone>

/** How many monster figures a row shows. */
const SPRITES = 3
const SPRITE_W = 40
const ROW_H = 76
const SPRITE_H = ROW_H - spacing.md * 2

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
  const shown = row.monsters.slice(0, SPRITES)
  return (
    <Pressable onPress={() => onPress(row.map)} accessibilityRole="button" style={[styles.row, !row.reachable && { opacity: 0.55 }]}>
      {shown.length > 0 ? (
        <View style={[styles.sprites, { width: SPRITE_W * shown.length }]}>
          {shown.map((monster) => (
            // Still frame: a row must not run its own animation loop (12 rows would be 36 moving canvases).
            <SpriteView key={monster.id} sheet={monsterSheetOf(monster.aegisName)} label={monster.name} group="idle" facing={0} frame={0} startedAtMs={0} width={SPRITE_W} height={SPRITE_H} />
          ))}
        </View>
      ) : null}
      <View style={styles.text}>
        <Text kind="heading" numberOfLines={2}>{row.name}</Text>
        <View style={styles.meta}>
          <Text kind="small" tone={row.reachable ? 'muted' : 'bad'}>{distanceText(row)}{levels}</Text>
          {row.difficulty !== null ? <ChipTag text={difficultyText[row.difficulty]} tone={tagTone[row.difficulty]} /> : null}
          {current ? <Text kind="small" tone="good">farming here</Text> : null}
        </View>
      </View>
    </Pressable>
  )
})

const styles = StyleSheet.create({
  row: { minHeight: ROW_H, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md, paddingHorizontal: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.line },
  sprites: { flexDirection: 'row', height: SPRITE_H },
  text: { flex: 1, gap: spacing.sm },
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: spacing.md, rowGap: spacing.sm }
})
