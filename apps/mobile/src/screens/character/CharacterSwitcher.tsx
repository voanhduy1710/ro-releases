import { memo, useCallback, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import type { Gender } from '../../data/asset-lookup.ts'
import { SpriteView } from '../../render/SpriteView.tsx'
import { useGame } from '../../store/use-game.ts'
import { Badge } from '../../ui/Badge.tsx'
import { Button } from '../../ui/Button.tsx'
import { Sheet } from '../../ui/Sheet.tsx'
import { Text } from '../../ui/Text.tsx'
import { colors, radius, spacing } from '../../ui/theme.ts'
import { jobName } from '../fight/member-view.ts'
import { bodySheetOf, headSheetOf } from '../fight/sheets.ts'
import { Roster } from '../roster/Roster.tsx'
import { unspentPoints } from './points-view.ts'

/** The switcher row's fixed height: one row, however many characters the account has. */
export const SWITCHER_HEIGHT = 56

/** The head box: the figure is drawn one sheet pixel per point and cut to its head and shoulders. */
const HEAD_WIDTH = 40
const HEAD_HEIGHT = 48
/** The figure's own box; SpriteView stands the feet 0.8 of the way down it, so the head lands near the top. */
const FIGURE_HEIGHT = 96

interface Row {
  name: string
  job: string
  baseLevel: number
  jobLevel: number
  points: number
  bodyJob: string
  gender: Gender
  hairStyle: number
  hairColor: number
  clothesColor: number
}

/**
 * What the row shows, as one string: levels, points and looks change rarely, exp and HP every tick, so the row draws
 * again only when something it shows changes.
 */
function useRow(characterId: string): Row | null {
  const joined = useGame((store) => {
    const character = store.state.characters[characterId]
    if (character === undefined) return ''
    const { status, skill } = unspentPoints(character)
    return [
      character.name,
      jobName(character, store.data),
      character.baseLevel,
      character.jobLevel,
      status + skill,
      character.job,
      character.gender,
      character.hair.style,
      character.hair.color,
      character.clothesColor ?? 0
    ].join('\u0001')
  })
  if (joined === '') return null
  const [name = '', job = '', base = '0', jobLevel = '0', points = '0', bodyJob = '', gender = 'Male', style = '0', hair = '0', clothes = '0'] = joined.split('\u0001')
  return {
    name,
    job,
    baseLevel: Number(base),
    jobLevel: Number(jobLevel),
    points: Number(points),
    bodyJob,
    gender: gender as Gender,
    hairStyle: Number(style),
    hairColor: Number(hair),
    clothesColor: Number(clothes)
  }
}

/** The character's head and shoulders, at the art's own size. */
function Head({ row }: { row: Row }) {
  return (
    <View style={styles.head}>
      <SpriteView
        sheet={bodySheetOf(row.bodyJob, row.gender, row.clothesColor)}
        head={headSheetOf(row.hairStyle, row.gender, row.hairColor)}
        label={row.name}
        group="idle"
        facing={0}
        startedAtMs={0}
        frame={0}
        scale={1}
        width={HEAD_WIDTH}
        height={FIGURE_HEIGHT}
      />
    </View>
  )
}

/**
 * Task 4.1: the Character tab's header - one 56 dp row with the shown character (head, name, job, levels, unspent
 * points) and "Switch", which opens the roster in a sheet. A tap on a character there shows it; the roster's "+ New",
 * its "⋯" page (party, build plan, delete) and slot buying stay reachable inside the sheet.
 */
export const CharacterSwitcher = memo(function CharacterSwitcher({ characterId, onPick }: { characterId: string; onPick: (id: string) => void }) {
  const row = useRow(characterId)
  const [open, setOpen] = useState(false)
  const close = useCallback(() => setOpen(false), [])
  const pick = useCallback(
    (id: string) => {
      setOpen(false)
      onPick(id)
    },
    [onPick]
  )
  if (row === null) return null
  const levels = `Lv ${row.baseLevel} / ${row.jobLevel}`
  return (
    <>
      <View style={styles.row} testID="character-switcher">
        <Head row={row} />
        <View style={styles.text}>
          <Text kind="heading" numberOfLines={1}>
            {row.name}
          </Text>
          <Text kind="small" tone="muted" numberOfLines={1}>
            {`${row.job} · ${levels}`}
          </Text>
        </View>
        {row.points > 0 ? (
          <View accessibilityLabel={`${row.points} points to spend`} testID="switcher-points">
            <Badge count={row.points} tone="warn" />
          </View>
        ) : null}
        <Button label="Switch" onPress={() => setOpen(true)} minWidth={72} accessibilityHint="Opens the roster to show another character" testID="switcher-open" />
      </View>
      <Sheet visible={open} title="Switch character" onRequestClose={close} height="full" testID="switch-sheet">
        <Roster onPick={pick} currentId={characterId} onLeave={close} />
      </Sheet>
    </>
  )
})

const styles = StyleSheet.create({
  row: {
    height: SWITCHER_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    marginHorizontal: spacing.md,
    marginBottom: spacing.sm,
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.panelBorder,
    borderRadius: radius.card
  },
  head: { width: HEAD_WIDTH, height: HEAD_HEIGHT, overflow: 'hidden', backgroundColor: colors.iconBox, borderWidth: 1, borderColor: colors.iconBoxBorder },
  text: { flex: 1, minWidth: 0 }
})
