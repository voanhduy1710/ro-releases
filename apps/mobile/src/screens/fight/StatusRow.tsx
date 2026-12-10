import type { Party } from '@ro-idle/game-core'
import { StyleSheet, View } from 'react-native'
import { SpriteCanvas, spriteNowMs } from '../../render/SpriteCanvas.tsx'
import { gameStore, useCharacter, useGame } from '../../store/use-game.ts'
import { Gauge } from '../../ui/Gauge.tsx'
import { Text } from '../../ui/Text.tsx'
import { colors } from '../../ui/theme.ts'
import { maximaOf } from './maxima.ts'
import { expBarText, memberView } from './member-view.ts'
import type { Scene } from './scene-model.ts'
import { headSheetOf } from './sheets.ts'

const PORTRAIT = 64
/** The bar label's column (HP, SP) and the numbers' column: the exp line keeps both, so its bar lines up with theirs. */
const LABEL_WIDTH = 18
const VALUE_WIDTH = 74
/** A head sheet draws the head about 67 px above its origin, so the origin sits this far below the box's centre. */
const HEAD_ORIGIN_BELOW_CENTRE = 134

/** One bar line: the label, the gauge and the numbers. */
function BarLine({ label, kind, value, max }: { label: string; kind: 'hp' | 'sp'; value: number; max: number }) {
  return (
    <View style={styles.barLine}>
      <Text kind="small" style={styles.barLabel}>
        {label}
      </Text>
      <View style={styles.gauge}>
        <Gauge kind={kind} value={value} max={max} />
      </View>
      <Text kind="small" style={styles.barValue} numberOfLines={1}>
        {Math.max(0, value)} / {max}
      </Text>
    </View>
  )
}

/**
 * One member of the party: face, name, job and level, what it is doing, HP and SP, and a thin exp bar. HP and SP
 * come from the scene while a fight runs (the state only holds them between fights).
 */
export function StatusRow({ characterId, party, scene }: { characterId: string; party: Party; scene: Scene }) {
  const character = useCharacter(characterId)
  const data = useGame((store) => store.data)
  if (character === undefined) return null
  const maxima = maximaOf(character, gameStore.getState().state, data)
  const view = memberView(character, maxima, party, scene, data, spriteNowMs())
  const head = headSheetOf(character.hair.style, character.gender, character.hair.color)
  return (
    <View style={styles.row}>
      <View style={styles.portrait}>
        <SpriteCanvas
          width={PORTRAIT}
          height={PORTRAIT}
          sprites={[{ key: 'face', sheet: head, label: '', group: 'idle', facing: 0, x: PORTRAIT / 2, y: PORTRAIT / 2 + HEAD_ORIGIN_BELOW_CENTRE, scale: 2, startedAtMs: 0, frame: 0 }]}
        />
      </View>
      <View style={styles.body}>
        <View style={styles.nameLine}>
          <Text kind="heading" numberOfLines={1}>
            {view.name}
          </Text>
          <Text kind="small" tone="muted" numberOfLines={1} style={styles.job}>
            {view.jobText}
          </Text>
          <Text kind="small" tone="info" numberOfLines={1} style={styles.action}>
            {view.action}
          </Text>
        </View>
        <BarLine label="HP" kind="hp" value={view.hp} max={view.maxHp} />
        <BarLine label="SP" kind="sp" value={view.sp} max={view.maxSp} />
        <View style={styles.expLine}>
          <View style={styles.barLabel} />
          <View style={styles.gauge}>
            <Gauge kind="exp" size="mini" value={view.baseExp} max={Math.max(1, view.baseExpNeeded)} />
          </View>
          <View testID="exp-text" style={styles.expValue}>
            <Text kind="small" tone="muted" numberOfLines={1} style={styles.expText}>
              {expBarText(view.baseExp, view.baseExpNeeded)}
            </Text>
          </View>
        </View>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  portrait: { width: PORTRAIT, height: PORTRAIT, overflow: 'hidden', backgroundColor: colors.iconBox, borderWidth: 1, borderColor: colors.iconBoxBorder },
  body: { flex: 1, minWidth: 0, gap: 2 },
  nameLine: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  job: { flexShrink: 1 },
  action: { flexShrink: 1, marginLeft: 'auto', textAlign: 'right' },
  barLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  barLabel: { width: LABEL_WIDTH, fontWeight: '700' },
  gauge: { flex: 1 },
  barValue: { width: VALUE_WIDTH, textAlign: 'right', fontVariant: ['tabular-nums'] },
  expLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  // At least the numbers' width, so the exp bar ends where the HP and SP bars end; a long "12,050 / 25,000 · 48%"
  // takes a little more room rather than being cut.
  expValue: { minWidth: VALUE_WIDTH, alignItems: 'flex-end' },
  expText: { textAlign: 'right', fontVariant: ['tabular-nums'] }
})
