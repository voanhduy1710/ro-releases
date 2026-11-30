import { Image, Pressable, StyleSheet, View } from 'react-native'
import type { Stat } from '@ro-idle/game-data'
import type { Character, Derived, GameData, GameState, WornSlot } from '@ro-idle/game-core'
import { assetIndex } from '../../data/asset-index.ts'
import { SpriteView } from '../../render/SpriteView.tsx'
import { piece, useBoxSize } from '../../ui/art.tsx'
import { Text } from '../../ui/Text.tsx'
import { bodySheetOf, headSheetOf } from '../fight/sheets.ts'
import { LEFT_SLOTS, RIGHT_SLOTS, wornIn } from './equip-options.ts'
import {
  artScale,
  EQUIP_ART,
  EQUIP_FIGURE,
  EQUIP_SLOTS,
  scaled,
  STATUS_ART,
  STATUS_NUMBERS,
  STATUS_STAT_ROWS,
  type ArtRect
} from './ro-window-layout.ts'
import { statText, statusNumbers, type StatRow } from './stat-rows.ts'

/** The client's text colours: values black, names of worn pieces dark navy. */
const INK = '#000000'
const NAVY = '#283c65'

interface Props {
  character: Character
  derived: Derived
  state: GameState
  data: GameData
  rows: StatRow[]
  onRaise: (stat: Stat) => void
  /** A press on an equipment place: opens that place in the Equipment tab. */
  onSlot?: ((slot: WornSlot) => void) | undefined
}

const slotTitle = (slot: WornSlot): string => [...LEFT_SLOTS, ...RIGHT_SLOTS].find((info) => info.slot === slot)?.title ?? slot

/** Absolute placement of an art rectangle at the window's scale. */
const at = (rect: ArtRect, scale: number) => ({ position: 'absolute' as const, ...scaled(rect, scale) })

/**
 * The client's Equip window with the Status window under it, drawn on the client's own art (`equipwin_bg`,
 * `statwin_bg`) scaled to the width there is: the ten places around the character, then the six stats with their
 * raise arrows and costs, and Atk to Guild on the right.
 */
export function EquipStatusWindow({ character, derived, state, data, rows, onRaise, onSlot }: Props) {
  const { size, onLayout } = useBoxSize()
  const scale = artScale(size?.width ?? 0, EQUIP_ART.width)
  const numbers = statusNumbers(character, derived)
  const font = (art: number) => ({ fontSize: art * scale, lineHeight: (art + 2) * scale })

  return (
    <View onLayout={onLayout} style={styles.frame} testID="equip-status-window">
      {size === null ? null : (
        <>
          <View style={{ width: EQUIP_ART.width * scale, height: EQUIP_ART.height * scale }}>
            <Image source={piece(EQUIP_ART.name).source} resizeMode="stretch" fadeDuration={0} style={[styles.art, { width: EQUIP_ART.width * scale, height: EQUIP_ART.height * scale }]} />
            <View style={at(EQUIP_FIGURE, scale)} pointerEvents="none">
              <SpriteView
                sheet={bodySheetOf(character.job, character.gender, character.clothesColor ?? 0)}
                head={headSheetOf(character.hair.style, character.gender, character.hair.color)}
                label={character.name}
                group="idle"
                facing={0}
                startedAtMs={0}
                scale={Math.max(1, Math.round(scale))}
                width={EQUIP_FIGURE.width * scale}
                // SpriteView stands the feet 0.8 of the way down its box: put them on the art's shadow.
                height={(EQUIP_FIGURE.feetY * scale) / 0.8}
              />
            </View>
            {EQUIP_SLOTS.map((layout) => {
              const worn = wornIn(character, layout.slot, state, data)
              const icon = worn === null ? null : assetIndex.itemIcon(worn.itemId)
              const name = worn === null ? null : `${worn.refine > 0 ? `+${worn.refine} ` : ''}${worn.name}`
              return (
                <Pressable
                  key={layout.slot}
                  accessibilityRole="button"
                  accessibilityLabel={`${slotTitle(layout.slot)}: ${name ?? 'empty'}`}
                  onPress={onSlot === undefined ? undefined : () => onSlot(layout.slot)}
                  style={at(layout.area, scale)}
                  testID={`ro-slot-${layout.slot}`}
                >
                  {icon !== null ? (
                    <Image
                      source={icon}
                      resizeMode="stretch"
                      fadeDuration={0}
                      style={{ position: 'absolute', ...scaled({ ...layout.icon, x: layout.icon.x - layout.area.x, y: layout.icon.y - layout.area.y }, scale) }}
                    />
                  ) : null}
                  {name !== null ? (
                    <View
                      style={[
                        styles.nameBox,
                        scaled({ ...layout.name, x: layout.name.x - layout.area.x, y: layout.name.y - layout.area.y }, scale),
                        { alignItems: layout.side === 'left' ? 'flex-start' : 'flex-end' }
                      ]}
                    >
                      <Text numberOfLines={2} style={[font(11), { lineHeight: 12 * scale, color: NAVY, textAlign: layout.side === 'left' ? 'left' : 'right' }]}>
                        {name}
                      </Text>
                    </View>
                  ) : null}
                </Pressable>
              )
            })}
          </View>

          <View style={[styles.statusBar, { width: STATUS_ART.width * scale, height: 14 * scale, paddingLeft: 6 * scale }]}>
            <Text style={[font(10), styles.statusTitle]}>Status</Text>
          </View>

          <View style={{ width: STATUS_ART.width * scale, height: STATUS_ART.height * scale }}>
            <Image source={piece(STATUS_ART.name).source} resizeMode="stretch" fadeDuration={0} style={[styles.art, { width: STATUS_ART.width * scale, height: STATUS_ART.height * scale }]} />
            {STATUS_STAT_ROWS.map((layout) => {
              const row = rows.find((one) => one.stat === layout.stat)
              if (row === undefined) return null
              return (
                <View key={layout.stat} style={StyleSheet.absoluteFill} pointerEvents="box-none">
                  <Text numberOfLines={1} style={[at(layout.value, scale), font(10), styles.left, { paddingLeft: 2 * scale }]}>
                    {statText(row)}
                  </Text>
                  <Text numberOfLines={1} style={[at(layout.cost, scale), font(10), styles.right, { paddingRight: 2 * scale }]}>
                    {row.cost === null ? '' : String(row.cost)}
                  </Text>
                  {row.canRaise ? (
                    <Image source={piece('arw_up').source} resizeMode="stretch" fadeDuration={0} style={at(layout.raise, scale)} />
                  ) : null}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Raise ${row.label}${row.cost === null ? '' : `, costs ${row.cost}`}`}
                    accessibilityState={{ disabled: !row.canRaise }}
                    disabled={!row.canRaise}
                    onPress={() => onRaise(row.stat)}
                    style={at(layout.touch, scale)}
                    testID={`raise-${row.stat}`}
                  />
                </View>
              )
            })}
            {STATUS_NUMBERS.map(({ key, rect }) => (
              <Text key={key} numberOfLines={1} style={[at(rect, scale), font(10), styles.right]}>
                {numbers[key]}
              </Text>
            ))}
          </View>
        </>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  frame: { width: '100%', alignItems: 'center', minHeight: 1 },
  art: { position: 'absolute', left: 0, top: 0 },
  nameBox: { position: 'absolute', justifyContent: 'center', backgroundColor: '#ffffff' },
  statusBar: { justifyContent: 'center', backgroundColor: '#e3e9f6', borderTopWidth: 1, borderBottomWidth: 1, borderColor: '#c3c3c3' },
  statusTitle: { color: NAVY, fontWeight: '700' },
  left: { color: INK, textAlign: 'left' },
  right: { color: INK, textAlign: 'right' }
})
