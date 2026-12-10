import type { Party } from '@ro-idle/game-core'
import { useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { spriteNowMs } from '../../render/SpriteCanvas.tsx'
import { gameStore, useCharacter, useGame } from '../../store/use-game.ts'
import { useBoxSize } from '../../ui/art.tsx'
import { ThreeSliceArt, trio } from '../../ui/FrameArt.tsx'
import { useLook } from '../../ui/look.tsx'
import { Gauge } from '../../ui/Gauge.tsx'
import { Text } from '../../ui/Text.tsx'
import { colors } from '../../ui/theme.ts'
import { maximaOf } from './maxima.ts'
import { expPercentText, memberView } from './member-view.ts'
import type { Scene } from './scene-model.ts'
import { StatusRow } from './StatusRow.tsx'

/** Above this many members the Party window shows the compact grid instead of a full row each. */
export const FULL_ROWS_UP_TO = 4

/** Whether a party of `members` gets the compact grid. */
export function usesCompactGrid(members: number): boolean {
  return members > FULL_ROWS_UP_TO
}

/**
 * One cell: name, HP bar and SP bar. HP and SP come from the scene while a fight runs. In look A (the Fight screen)
 * the cell is drawn on the client's button art (pressed while its row is open); in look B it is a flat box.
 */
function Cell({ characterId, party, scene, open, onPress }: { characterId: string; party: Party; scene: Scene; open: boolean; onPress: () => void }) {
  const character = useCharacter(characterId)
  const data = useGame((store) => store.data)
  const look = useLook()
  const { size, onLayout } = useBoxSize()
  if (character === undefined) return <View style={styles.cell} />
  const maxima = maximaOf(character, gameStore.getState().state, data)
  const view = memberView(character, maxima, party, scene, data, spriteNowMs())
  const down = view.hp <= 0
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      testID={`cell-${characterId}`}
      onLayout={onLayout}
      style={[styles.cell, look === 'a' ? styles.art : [styles.flat, open && styles.flatOpen]]}
    >
      {look === 'a' && size !== null ? (
        <ThreeSliceArt pieces={trio(open ? 'btn_press_' : 'btn_out_')} width={size.width} height={size.height} scale={2} />
      ) : null}
      <View style={styles.nameLine}>
        <View style={styles.nameBox}>
          <Text kind="small" tone={down ? 'bad' : 'normal'} numberOfLines={1} style={{ fontWeight: '700' }}>
            {view.name}
          </Text>
        </View>
        <View testID={`cell-exp-${characterId}`}>
          <Text kind="small" tone="muted" numberOfLines={1}>
            {expPercentText(view.baseExp, view.baseExpNeeded)}
          </Text>
        </View>
      </View>
      <Gauge kind="hp" size="mini" value={view.hp} max={view.maxHp} />
      <Gauge kind="sp" size="mini" value={view.sp} max={view.maxSp} style={{ marginTop: 2 }} />
    </Pressable>
  )
}

/**
 * Stage 4 Task 9: the Party window of the Fight screen for more than 4 members: a grid of 3 columns (name, HP bar,
 * SP bar). A tap opens that member's full row, with what it is doing, under the grid; a second tap closes it.
 */
export function CompactStatusGrid({ party, scene }: { party: Party; scene: Scene }) {
  const [openId, setOpenId] = useState<string | null>(null)
  const shown = openId !== null && party.members.includes(openId) ? openId : null
  return (
    <View testID="compact-grid">
      <View style={styles.grid}>
        {party.members.map((id) => (
          <Cell key={id} characterId={id} party={party} scene={scene} open={id === shown} onPress={() => setOpenId(id === shown ? null : id)} />
        ))}
      </View>
      {shown !== null ? <StatusRow characterId={shown} party={party} scene={scene} /> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  cell: { width: '32%', flexGrow: 1, minHeight: 44, paddingVertical: 5, paddingHorizontal: 8, gap: 2 },
  nameLine: { flexDirection: 'row', alignItems: 'baseline', gap: 4 },
  nameBox: { flex: 1, minWidth: 0 },
  art: { position: 'relative' },
  flat: { borderWidth: 1, borderColor: colors.line, borderRadius: 4 },
  flatOpen: { borderColor: colors.accent, backgroundColor: colors.buttonFlat }
})
