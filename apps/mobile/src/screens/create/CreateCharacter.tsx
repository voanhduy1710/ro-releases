import { tuning, type BuildPlanPresetId } from '@ro-idle/game-core'
import { useRouter } from 'expo-router'
import { useMemo, useState } from 'react'
import { KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { assetIndex } from '../../data/asset-index.ts'
import type { Gender } from '../../data/asset-lookup.ts'
import { SpriteView } from '../../render/SpriteView.tsx'
import { spriteNowMs } from '../../render/SpriteCanvas.tsx'
import { gameStore, useGame } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { ListRow } from '../../ui/ListRow.tsx'
import { LookScope } from '../../ui/look.tsx'
import { Scroller } from '../../ui/Scroller.tsx'
import { Text } from '../../ui/Text.tsx'
import { TextField } from '../../ui/TextField.tsx'
import { Window } from '../../ui/Window.tsx'
import { colors } from '../../ui/theme.ts'
import {
  HAIR_PAGE_COUNT,
  HAIR_STYLE_COUNT,
  cyclePage,
  cycleHair,
  nameProblem,
  nextFacing,
  pageOfHair,
  presetProblem,
  presetRows,
  previewSheets,
  refusalPlace
} from './create-form.ts'
import { submitCharacter } from './create-submit.ts'
import { HairGrid } from './HairGrid.tsx'

const STAGE_HEIGHT = 250
const STAGE_SCALE = 2

/**
 * The character creation screen: a large idle preview of the Novice, the name, the gender, the hair style and the
 * build plan preset (owner decision 2026-11-24: picked per character at creation; a flat Look B list).
 * "Create" sends the engine's command; the screen decides nothing about the rules. With no character yet there
 * is nowhere to go back to, so Cancel is not offered.
 */
export function CreateCharacter() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const hasCharacter = useGame((store) => Object.keys(store.state.characters).length > 0)

  const [name, setName] = useState('')
  const [touched, setTouched] = useState(false)
  const [gender, setGender] = useState<Gender>('Male')
  const [style, setStyle] = useState(1)
  const [page, setPage] = useState(0)
  const [facing, setFacing] = useState(0)
  const [preset, setPreset] = useState<BuildPlanPresetId | null>(null)
  const [refusal, setRefusal] = useState<{ place: 'name' | 'form'; text: string } | null>(null)
  const [startedAtMs] = useState(spriteNowMs)

  const problem = nameProblem(name)
  const shownProblem = refusal?.place === 'name' ? refusal.text : touched || name.length > 0 ? problem : null
  const sheets = useMemo(() => previewSheets(assetIndex, gender, style), [gender, style])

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
    if (problem !== null || presetProblem(preset) !== null) return
    const outcome = submitCharacter(gameStore, name, gender, style, preset)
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
              <View style={styles.stage}>
                <SpriteView
                  sheet={sheets.body}
                  head={sheets.head}
                  label={`Novice ${gender}`}
                  group="idle"
                  facing={facing}
                  startedAtMs={startedAtMs}
                  scale={STAGE_SCALE}
                  width={160}
                  height={STAGE_HEIGHT}
                />
                <View style={styles.turn}>
                  <Button label="Turn" minWidth={72} onPress={() => setFacing(nextFacing(facing))} testID="turn" />
                </View>
              </View>

              <Window title="Name">
                <TextField
                  testID="name"
                  accessibilityLabel="Name"
                  value={name}
                  onChangeText={changeName}
                  placeholder="Your character's name"
                  invalid={shownProblem !== null}
                  onSubmitEditing={create}
                />
                <Text kind="small" tone={shownProblem === null ? 'muted' : 'bad'} style={{ marginTop: 4 }}>
                  {shownProblem ?? `Up to ${tuning.maxNameLength} letters`}
                </Text>
              </Window>

              <Window title="Gender">
                <View style={styles.row}>
                  <Button label="Male" selected={gender === 'Male'} onPress={() => setGender('Male')} style={{ flex: 1 }} testID="gender-male" />
                  <Button label="Female" selected={gender === 'Female'} onPress={() => setGender('Female')} style={{ flex: 1 }} testID="gender-female" />
                </View>
              </Window>

              <Window title={`Hair style · ${style} of ${HAIR_STYLE_COUNT}`}>
                <HairGrid page={page} selected={style} gender={gender} onSelect={chooseStyle} />
                <View style={[styles.row, { marginTop: 6 }]}>
                  <Button label="‹ Style" onPress={() => chooseStyle(cycleHair(style, -1))} style={{ flex: 1 }} testID="style-previous" />
                  <Button label="Style ›" onPress={() => chooseStyle(cycleHair(style, 1))} style={{ flex: 1 }} testID="style-next" />
                </View>
                <View style={[styles.row, { marginTop: 4 }]}>
                  <Button label="‹ Page" onPress={() => setPage(cyclePage(page, -1))} style={{ flex: 1 }} testID="page-previous" />
                  <Text kind="small" tone="muted" style={{ alignSelf: 'center' }}>
                    {page + 1} / {HAIR_PAGE_COUNT}
                  </Text>
                  <Button label="Page ›" onPress={() => setPage(cyclePage(page, 1))} style={{ flex: 1 }} testID="page-next" />
                </View>
                <Text kind="small" tone="muted" style={{ marginTop: 6 }}>
                  Hair and clothes dyes are picked after creating, in Character → Status → Look.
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
              {refusal?.place === 'form' ? (
                <Text kind="small" tone="bad" style={{ textAlign: 'center' }}>
                  {refusal.text}
                </Text>
              ) : null}
              <View style={styles.row}>
                {hasCharacter ? <Button label="Cancel" onPress={cancel} style={{ flex: 1 }} testID="cancel" /> : null}
                <Button label="Create character" onPress={create} disabled={problem !== null || preset === null} style={{ flex: 2 }} testID="create" />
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
  stage: { height: STAGE_HEIGHT, alignItems: 'center', backgroundColor: '#6fa84a', borderRadius: 4, overflow: 'hidden' },
  turn: { position: 'absolute', right: 6, bottom: 6 },
  row: { flexDirection: 'row', gap: 8 },
  bottom: { paddingHorizontal: 4, paddingTop: 4, gap: 4 }
})
