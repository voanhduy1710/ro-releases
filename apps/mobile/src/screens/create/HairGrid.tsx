import { useMemo, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { assetIndex } from '../../data/asset-index.ts'
import type { Gender } from '../../data/asset-lookup.ts'
import { SpriteCanvas, spriteNowMs, type SpriteSpec } from '../../render/SpriteCanvas.tsx'
import { useBoxSize } from '../../ui/art.tsx'
import { Text } from '../../ui/Text.tsx'
import { colors } from '../../ui/theme.ts'
import { HAIRS_PER_PAGE, hairOnPage } from './create-form.ts'

const COLUMNS = 4
const GAP = 6
const CELL_HEIGHT = 100
/** The number under each sprite takes this much of the cell's height. */
const LABEL_HEIGHT = 20
const SPRITE_SCALE = 0.8

interface Props {
  page: number
  selected: number
  gender: Gender
  onSelect: (style: number) => void
}

/**
 * One page of hair styles as a grid of cells, each showing the Novice with that head. The cells are plain touch
 * targets; all the sprites of the page are drawn in one canvas laid over them (a canvas per cell would cost a
 * drawing surface each).
 */
export function HairGrid({ page, selected, gender, onSelect }: Props) {
  const { size, onLayout } = useBoxSize()
  const [startedAtMs] = useState(spriteNowMs)
  const shown = hairOnPage(page)
  const rows = Math.ceil(HAIRS_PER_PAGE / COLUMNS)
  const width = size?.width ?? 0
  const cellWidth = (width - GAP * (COLUMNS - 1)) / COLUMNS
  const height = rows * CELL_HEIGHT + (rows - 1) * GAP

  const body = useMemo(() => assetIndex.bodySheet('Novice', gender), [gender])
  const sprites = useMemo<SpriteSpec[]>(
    () =>
      shown.map((style, i) => ({
        key: `hair${style}`,
        sheet: body,
        head: assetIndex.headSheet(style, gender),
        label: `Hair ${style}`,
        group: 'idle',
        facing: 0,
        frame: 0,
        scale: SPRITE_SCALE,
        startedAtMs,
        x: (i % COLUMNS) * (cellWidth + GAP) + cellWidth / 2,
        y: Math.floor(i / COLUMNS) * (CELL_HEIGHT + GAP) + CELL_HEIGHT - LABEL_HEIGHT - 4
      })),
    [shown.join(','), body, gender, cellWidth, startedAtMs]
  )

  return (
    <View onLayout={onLayout} style={{ height }}>
      {shown.map((style, i) => (
        <Pressable
          key={style}
          testID={`hair-${style}`}
          accessibilityRole="button"
          accessibilityLabel={`Hair style ${style}`}
          accessibilityState={{ selected: style === selected }}
          onPress={() => onSelect(style)}
          style={[
            cellStyle.cell,
            style === selected && cellStyle.chosen,
            {
              left: (i % COLUMNS) * (cellWidth + GAP),
              top: Math.floor(i / COLUMNS) * (CELL_HEIGHT + GAP),
              width: cellWidth,
              height: CELL_HEIGHT
            }
          ]}
        >
          <Text kind="small" style={{ marginBottom: 2 }}>
            {style}
          </Text>
        </Pressable>
      ))}
      {size === null ? null : (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <SpriteCanvas width={width} height={height} sprites={sprites} />
        </View>
      )}
    </View>
  )
}

const cellStyle = StyleSheet.create({
  cell: {
    position: 'absolute',
    justifyContent: 'flex-end',
    alignItems: 'center',
    backgroundColor: colors.iconBox,
    borderWidth: 2,
    borderColor: colors.iconBoxBorder,
    borderRadius: 2
  },
  chosen: { backgroundColor: colors.hairChosen, borderColor: colors.hairChosenBorder }
})
