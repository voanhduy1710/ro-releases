import { StyleSheet, View } from 'react-native'
import type { Character } from '@ro-idle/game-core'
import { SpriteView } from '../../render/SpriteView.tsx'
import { Gauge } from '../../ui/Gauge.tsx'
import { Text } from '../../ui/Text.tsx'
import { Window } from '../../ui/Window.tsx'
import { colors } from '../../ui/theme.ts'
import { bodySheetOf, headSheetOf } from '../fight/sheets.ts'
import type { ExpBar, HeaderView } from './header-view.ts'

/** The character as a standing figure, in a box of its own. */
export function CharacterPreview({ character, width, height }: { character: Character; width: number; height: number }) {
  return (
    <View style={[styles.preview, { width, height }]}>
      <SpriteView
        sheet={bodySheetOf(character.job, character.gender, character.clothesColor ?? 0)}
        head={headSheetOf(character.hair.style, character.gender, character.hair.color)}
        label={character.name}
        group="idle"
        facing={0}
        startedAtMs={0}
        scale={1.5}
        width={width}
        height={height}
      />
    </View>
  )
}

function BarLine({ label, kind, value, max, text }: { label: string; kind: 'hp' | 'sp' | 'exp'; value: number; max: number; text: string }) {
  return (
    <View style={styles.barLine}>
      <Text kind="small" style={styles.barLabel}>
        {label}
      </Text>
      <View style={{ flex: 1 }}>
        <Gauge kind={kind} value={value} max={Math.max(1, max)} />
      </View>
      <Text kind="small" style={styles.barValue} numberOfLines={1}>
        {text}
      </Text>
    </View>
  )
}

const expText = (bar: ExpBar): string => (bar.needed > 0 ? `${bar.value} / ${bar.needed}` : 'max')

/** The top card of Status: figure, name, job and levels, HP and SP (when the party is not in a fight) and the two exp bars. */
export function CharacterCard({ character, view }: { character: Character; view: HeaderView }) {
  return (
    <Window title={view.name}>
      <View style={styles.card}>
        <CharacterPreview character={character} width={96} height={128} />
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <Text kind="heading" numberOfLines={1}>
            {view.name}
          </Text>
          <Text kind="small" tone="muted" numberOfLines={2}>
            {`${view.job} · Base Lv ${view.baseLevel} · Job Lv ${view.jobLevel}`}
          </Text>
          {view.hp === null || view.sp === null ? (
            <Text kind="small" tone="info">
              {`In a fight · max HP ${view.maxHp} · max SP ${view.maxSp}`}
            </Text>
          ) : (
            <>
              <BarLine label="HP" kind="hp" value={view.hp} max={view.maxHp} text={`${view.hp} / ${view.maxHp}`} />
              <BarLine label="SP" kind="sp" value={view.sp} max={view.maxSp} text={`${view.sp} / ${view.maxSp}`} />
            </>
          )}
          <BarLine label="Base" kind="exp" value={view.base.value} max={view.base.needed} text={expText(view.base)} />
          <BarLine label="Job" kind="exp" value={view.jobExp.value} max={view.jobExp.needed} text={expText(view.jobExp)} />
        </View>
      </View>
    </Window>
  )
}

const styles = StyleSheet.create({
  preview: { backgroundColor: colors.iconBox, borderWidth: 1, borderColor: colors.iconBoxBorder, overflow: 'hidden' },
  card: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  barLine: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  barLabel: { width: 30, fontWeight: '700' },
  barValue: { minWidth: 62, textAlign: 'right', fontVariant: ['tabular-nums'] }
})
