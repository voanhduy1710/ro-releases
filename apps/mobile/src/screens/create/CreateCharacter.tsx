import { STATS } from '@ro-idle/game-data'
import { creationProblem, startingStatsProblem, statRaiseCost, tuning, type BuildPlanPresetId } from '@ro-idle/game-core'
import { useRouter } from 'expo-router'
import { useMemo, useState } from 'react'
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { assetIndex } from '../../data/asset-index.ts'
import type { Gender } from '../../data/asset-lookup.ts'
import { SpriteView } from '../../render/SpriteView.tsx'
import { spriteNowMs } from '../../render/SpriteCanvas.tsx'
import { gameStore, useGame } from '../../store/use-game.ts'
import { ArtImage, useBoxSize } from '../../ui/art.tsx'
import { Button } from '../../ui/Button.tsx'
import { ListRow } from '../../ui/ListRow.tsx'
import { LookScope } from '../../ui/look.tsx'
import { Scroller } from '../../ui/Scroller.tsx'
import { Text } from '../../ui/Text.tsx'
import { TextField } from '../../ui/TextField.tsx'
import { Window } from '../../ui/Window.tsx'
import { colors, minTouch } from '../../ui/theme.ts'
import {
  HAIR_COLOR,
  HAIR_PAGE_COUNT,
  HAIR_STYLE_COUNT,
  cyclePage,
  cycleHair,
  cycleHairColor,
  changeStartingStat,
  hexagonRim,
  nameProblem,
  nextFacing,
  pageOfHair,
  presetProblem,
  presetRows,
  previewSheets,
  refusalPlace,
  startingStats
} from './create-form.ts'
import { submitCharacter } from './create-submit.ts'
import { HairGrid } from './HairGrid.tsx'
import { StatHexagon } from './StatHexagon.tsx'

const STAGE_WIDTH = 104
const STAGE_HEIGHT = 150
const STAGE_SCALE = 1.5
/** Width of the preview column: the stage with an arrow on each side. */
const PREVIEW_WIDTH = STAGE_WIDTH + 2 * minTouch

/** One of the window's arrow buttons: the client's small arrow picture in a box big enough for a thumb. */
function ArrowButton({ art, label, onPress, testID }: { art: string; label: string; onPress: () => void; testID: string }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.arrow} testID={testID}>
      <ArtImage name={art} scale={2} />
    </Pressable>
  )
}

/**
 * The character creation screen, laid out like the client's "Make Your Character" window: the Novice with the hair
 * colour arrow above, the hair style arrows beside and the turn arrows under it; the stat hexagon and the stat
 * table; the name. Under it the gender, the hair style grid and the build plan preset (owner decision 2026-11-24:
 * picked per character at creation). The stats are the engine's: every stat starts at 1 with the starting points,
 * which the player allocates by hand; the plan spends later earnings only (owner 2026-12-01).
 * "Create" sends the engine's command; the screen decides nothing about the rules. With no character yet there
 * is nowhere to go back to, so Cancel is not offered.
 */
export function CreateCharacter() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const hasCharacter = useGame((store) => Object.keys(store.state.characters).length > 0)
  const data = useGame((store) => store.data)
  const locked = useGame((store) => creationProblem(store.state))

  const [name, setName] = useState('')
  const [touched, setTouched] = useState(false)
  const [gender, setGender] = useState<Gender>('Male')
  const [style, setStyle] = useState(1)
  const [hairColor, setHairColor] = useState(HAIR_COLOR)
  const [page, setPage] = useState(0)
  const [facing, setFacing] = useState(0)
  const [preset, setPreset] = useState<BuildPlanPresetId | null>(null)
  const [start, setStart] = useState(() => startingStats(gameStore.getState().state, data, 'Male', 1, null))
  const [refusal, setRefusal] = useState<{ place: 'name' | 'form'; text: string } | null>(null)
  const [startedAtMs] = useState(spriteNowMs)
  const top = useBoxSize()

  const problem = nameProblem(name)
  const shownProblem = refusal?.place === 'name' ? refusal.text : touched || name.length > 0 ? problem : null
  const dyes = assetIndex.hairColors(style, gender)
  const color = dyes.includes(hairColor) ? hairColor : HAIR_COLOR
  const sheets = useMemo(() => previewSheets(assetIndex, gender, style, color), [gender, style, color])
  const statProblem = startingStatsProblem(start.stats)
  const hexagonSize = Math.max(140, Math.min(240, (top.size?.width ?? 320) - PREVIEW_WIDTH - 4))

  const changeName = (text: string): void => {
    setName(text)
    setTouched(true)
    setRefusal(null)
  }
  const chooseStyle = (next: number): void => {
    setStyle(next)
    setPage(pageOfHair(next))
  }
  const create = (): void => {
    setTouched(true)
    if (problem !== null || presetProblem(preset) !== null || statProblem !== null || locked !== null) return
    const outcome = submitCharacter(gameStore, name, gender, style, preset, color, start.stats)
    if (outcome.ok) router.replace(outcome.route)
    else setRefusal({ place: refusalPlace(outcome.error), text: outcome.error.message })
  }
  const cancel = (): void => {
    if (router.canGoBack()) router.back()
    else router.replace('/fight')
  }

  // Look B: the owner keeps Look A for the Fight screen only (review M7).
  return (
    <LookScope surface="lists">
      <View style={styles.page}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.column}>
          <View style={{ flex: 1, paddingTop: insets.top }}>
            <Scroller contentStyle={{ padding: 4, gap: 6 }}>
              <Window title="Make Your Character" contentStyle={styles.makeContent}>
                <View style={styles.top} onLayout={top.onLayout}>
                  <View style={{ width: PREVIEW_WIDTH, alignItems: 'center' }}>
                    <ArrowButton art="arw_up" label={`Hair colour ${color}`} onPress={() => setHairColor(cycleHairColor(dyes, color, 1))} testID="hair-color-next" />
                    <View style={styles.stageRow}>
                      <ArrowButton art="arw_left" label="Previous hair style" onPress={() => chooseStyle(cycleHair(style, -1))} testID="style-previous" />
                      <View style={styles.stage}>
                        <SpriteView
                          sheet={sheets.body}
                          head={sheets.head}
                          label={`Novice ${gender}`}
                          group="idle"
                          facing={facing}
                          startedAtMs={startedAtMs}
                          scale={STAGE_SCALE}
                          width={STAGE_WIDTH}
                          height={STAGE_HEIGHT}
                        />
                      </View>
                      <ArrowButton art="arw_right" label="Next hair style" onPress={() => chooseStyle(cycleHair(style, 1))} testID="style-next" />
                    </View>
                    <View style={styles.turnRow}>
                      <ArrowButton
                        art="equip_preview_chr_arrow_rotate_l_out"
                        label="Turn left"
                        onPress={() => setFacing(nextFacing(facing, -1))}
                        testID="turn-left"
                      />
                      <Text kind="small" tone="muted">
                        {`Hair ${style} · ${color}`}
                      </Text>
                      <ArrowButton art="equip_preview_chr_arrow_rotate_r_out" label="Turn right" onPress={() => setFacing(nextFacing(facing))} testID="turn" />
                    </View>
                  </View>
                  <View style={styles.hexagon}>
                    <StatHexagon stats={start.stats} rim={hexagonRim(start.stats)} size={hexagonSize} />
                  </View>
                </View>

                <View style={styles.table} testID="stat-table">
                  {STATS.map((stat) => (
                    <View key={stat} style={styles.tableCell}>
                      <Text kind="heading" style={styles.tableLabel}>
                        {stat.toUpperCase()}
                      </Text>
                      <View style={styles.tableValue} testID={`start-${stat}`}>
                        <Text kind="number">{String(start.stats[stat])}</Text>
                      </View>
                      <Button label="−" minWidth={44} disabled={start.stats[stat] <= 1} onPress={() => setStart((current) => changeStartingStat(current, stat, -1))} testID={`stat-${stat}-minus`} />
                      <Button label="+" minWidth={44} disabled={statRaiseCost(start.stats[stat]) > start.pointsLeft} onPress={() => setStart((current) => changeStartingStat(current, stat, 1))} testID={`stat-${stat}-plus`} />
                    </View>
                  ))}
                </View>
                <Text kind="small" tone="muted" style={{ marginTop: 2 }}>
                  {`${start.pointsLeft} / 48 starting points left. Spend them with + and −; every stat is at least 1. The build plan spends points earned later.`}
                </Text>

                <View style={styles.nameRow}>
                  <Text kind="heading" style={{ color: colors.navy }}>
                    Name
                  </Text>
                  <View style={{ flex: 1 }}>
                    <TextField
                      testID="name"
                      accessibilityLabel="Name"
                      value={name}
                      onChangeText={changeName}
                      placeholder="Your character's name"
                      invalid={shownProblem !== null}
                      onSubmitEditing={create}
                    />
                  </View>
                </View>
                <Text kind="small" tone={shownProblem === null ? 'muted' : 'bad'} style={{ marginTop: 4 }}>
                  {shownProblem ?? `Up to ${tuning.maxNameLength} letters`}
                </Text>
                <View style={[styles.row, { marginTop: 6 }]}>
                  <Button label="Male" selected={gender === 'Male'} onPress={() => setGender('Male')} style={{ flex: 1 }} testID="gender-male" />
                  <Button label="Female" selected={gender === 'Female'} onPress={() => setGender('Female')} style={{ flex: 1 }} testID="gender-female" />
                </View>
              </Window>

              <Window title={`Hair style · ${style} of ${HAIR_STYLE_COUNT}`}>
                <HairGrid page={page} selected={style} gender={gender} onSelect={chooseStyle} />
                <View style={[styles.row, { marginTop: 4 }]}>
                  <Button label="‹ Page" onPress={() => setPage(cyclePage(page, -1))} style={{ flex: 1 }} testID="page-previous" />
                  <Text kind="small" tone="muted" style={{ alignSelf: 'center' }}>
                    {page + 1} / {HAIR_PAGE_COUNT}
                  </Text>
                  <Button label="Page ›" onPress={() => setPage(cyclePage(page, 1))} style={{ flex: 1 }} testID="page-next" />
                </View>
                <Text kind="small" tone="muted" style={{ marginTop: 6 }}>
                  Hair and clothes dyes can be changed any time in Character → Status → Look.
                </Text>
              </Window>

              <Window title="Build plan">
                <Text kind="small" tone="muted" style={{ marginBottom: 4 }}>
                  Spends stat and skill points at each level up. It can be changed later in the Party tab's roster.
                </Text>
                {presetRows().map((row, index, rows) => (
                  <ListRow
                    key={row.id}
                    title={row.name}
                    subtitle={row.description}
                    onPress={() => {
                      setPreset(row.id)
                      setRefusal(null)
                    }}
                    right={
                      <Text kind="heading" tone={preset === row.id ? 'good' : 'muted'}>
                        {preset === row.id ? '✓' : ''}
                      </Text>
                    }
                    last={index === rows.length - 1}
                    testID={`preset-${row.id}`}
                    selected={preset === row.id}
                  />
                ))}
                {preset === null ? (
                  <Text kind="small" tone="muted" style={{ marginTop: 4 }}>
                    {presetProblem(preset)}
                  </Text>
                ) : null}
              </Window>
            </Scroller>

            <View style={[styles.bottom, { paddingBottom: Math.max(insets.bottom, 4) }]}>
              {locked === null ? null : <Text kind="small" tone="bad">{locked}</Text>}
              {statProblem === null ? null : <Text kind="small" tone="muted">{statProblem}</Text>}
              {refusal?.place === 'form' ? (
                <Text kind="small" tone="bad" style={{ textAlign: 'center' }}>
                  {refusal.text}
                </Text>
              ) : null}
              <View style={styles.row}>
                {hasCharacter ? <Button label="Cancel" onPress={cancel} style={{ flex: 1 }} testID="cancel" /> : null}
                <Button label="Create character" onPress={create} disabled={problem !== null || preset === null || statProblem !== null || locked !== null} style={{ flex: 2 }} testID="create" />
              </View>
            </View>
          </View>
        </KeyboardAvoidingView>
      </View>
    </LookScope>
  )
}

const styles = StyleSheet.create({
  page: { flex: 1, alignItems: 'center', backgroundColor: colors.screen.b },
  column: { flex: 1, width: '100%', maxWidth: 480 },
  makeContent: { paddingHorizontal: 6 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  stageRow: { flexDirection: 'row', alignItems: 'center' },
  stage: { width: STAGE_WIDTH, height: STAGE_HEIGHT, overflow: 'hidden' },
  turnRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', alignSelf: 'stretch' },
  arrow: { width: minTouch, height: minTouch, alignItems: 'center', justifyContent: 'center' },
  hexagon: { flex: 1, alignItems: 'center' },
  table: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 4, borderTopWidth: 1, borderLeftWidth: 1, borderColor: '#c5d0ea' },
  tableCell: { width: '50%', flexDirection: 'row', alignItems: 'center', borderRightWidth: 1, borderBottomWidth: 1, borderColor: '#c5d0ea' },
  tableLabel: { width: 40, paddingVertical: 4, paddingLeft: 4, backgroundColor: '#c5d0ea', color: '#283c65' },
  tableValue: { flex: 1, paddingVertical: 4, alignItems: 'center' },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  row: { flexDirection: 'row', gap: 8 },
  bottom: { paddingHorizontal: 4, paddingTop: 4, gap: 4 }
})
