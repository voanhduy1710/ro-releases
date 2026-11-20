import { useMemo, useState } from 'react'
import { StyleSheet, Text, TextInput, View } from 'react-native'
import { assetIndex } from '../../data/asset-index.ts'
import type { Gender } from '../../data/asset-lookup.ts'
import { type DamageKind, DamageNumber } from '../DamageNumber.tsx'
import { SpriteCanvas, type SpriteSpec, spriteNowMs } from '../SpriteCanvas.tsx'
import { MISSING_MONSTER, headStyles, jobNames, monsterNames } from './catalogue.ts'
import { Chip, Choice, Row, Stepper } from './controls.tsx'

export interface SingleDemoStart {
  monster: string
  monsterGroup: string
  monsterFacing: number
  job: string
  gender: Gender
  head: number
  playerGroup: string
  playerFacing: number
  /** -1 animates; otherwise this frame is held. */
  frame: number
  /** Draws one sprite the way the extractor's viewer does (2×, origin at the same spot), for comparing by eye. */
  viewerLayout: 'off' | 'monster' | 'player'
}

const WIDTH = 360
const HEIGHT = 300
const FEET_Y = 240
const MONSTER_X = 125
const PLAYER_X = 228
const MISSING_X = 318
/** The viewer's canvas at zoom 2: 640 points across, origin at half the width and 70 % of the height. */
const VIEWER = { size: 640, x: 320, y: 448, scale: 2 }

const PLAYER_GROUPS = ['idle', 'walk', 'sit', 'ready', 'attack1', 'attack2', 'attack3', 'hurt', 'die', 'cast'] as const
const DAMAGE_KINDS: DamageKind[] = ['normal', 'critical', 'miss', 'heal', 'taken']
const FRAMES = [-1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22]

interface FloatingNumber {
  id: number
  kind: DamageKind
  value: number
  x: number
  y: number
}

/** A chosen monster, a chosen character and a monster without art, side by side in one canvas. */
export function SingleDemo({ start }: { start: SingleDemoStart }) {
  const [monster, setMonster] = useState(start.monster)
  const [monsterGroup, setMonsterGroup] = useState(start.monsterGroup)
  const [monsterFacing, setMonsterFacing] = useState(start.monsterFacing)
  const [job, setJob] = useState(start.job)
  const [gender, setGender] = useState<Gender>(start.gender)
  const [head, setHead] = useState(start.head)
  const [playerGroup, setPlayerGroup] = useState(start.playerGroup)
  const [playerFacing, setPlayerFacing] = useState(start.playerFacing)
  const [frame, setFrame] = useState(start.frame)
  const [loop, setLoop] = useState(true)
  const [startedAtMs, setStartedAtMs] = useState(spriteNowMs)
  const [numbers, setNumbers] = useState<FloatingNumber[]>([])
  const [search, setSearch] = useState('')

  const monsterSheet = useMemo(() => assetIndex.monsterSheet(monster), [monster])
  const bodySheet = useMemo(() => assetIndex.bodySheet(job, gender), [job, gender])
  const headSheet = useMemo(() => assetIndex.headSheet(head, gender), [head, gender])
  const monsterGroups = useMemo(() => [...new Set(monsterSheet?.json.actions.map((action) => action.group) ?? ['idle'])], [monsterSheet])
  const restart = () => setStartedAtMs(spriteNowMs())

  const sprites = useMemo<SpriteSpec[]>(() => {
    const timing = { startedAtMs, ...(loop ? { mode: 'loop' as const } : {}), ...(frame >= 0 ? { frame } : {}) }
    const monsterSpec = { key: 'monster', sheet: monsterSheet, label: monster, group: monsterGroup, facing: monsterFacing, ...timing }
    const playerSpec = {
      key: 'player',
      sheet: bodySheet,
      head: headSheet,
      label: `${job} ${gender}`,
      group: playerGroup,
      facing: playerFacing,
      ...timing
    }
    if (start.viewerLayout !== 'off') {
      const chosen = start.viewerLayout === 'monster' ? monsterSpec : playerSpec
      return [{ ...chosen, x: VIEWER.x, y: VIEWER.y, scale: VIEWER.scale }]
    }
    return [
      { ...monsterSpec, x: MONSTER_X, y: FEET_Y },
      { ...playerSpec, x: PLAYER_X, y: FEET_Y },
      {
        key: 'missing',
        sheet: assetIndex.monsterSheet(MISSING_MONSTER),
        label: MISSING_MONSTER,
        group: 'idle',
        facing: 0,
        x: MISSING_X,
        y: FEET_Y,
        startedAtMs
      }
    ]
  }, [monsterSheet, bodySheet, headSheet, monster, job, gender, monsterGroup, monsterFacing, playerGroup, playerFacing, frame, loop, startedAtMs, start.viewerLayout])

  const addNumber = (kind: DamageKind) => {
    const onParty = kind === 'taken' || kind === 'heal'
    const value = kind === 'critical' ? 1287 : 37 + Math.floor(Math.random() * 400)
    const id = Date.now() + Math.random()
    setNumbers((list) => [...list, { id, kind, value, x: (onParty ? PLAYER_X : MONSTER_X) + Math.round(Math.random() * 40 - 20), y: FEET_Y - 90 }])
  }

  if (start.viewerLayout !== 'off') {
    return (
      <View style={styles.viewerStage} testID="viewer-layout">
        <SpriteCanvas width={VIEWER.size} height={VIEWER.size} sprites={sprites} />
      </View>
    )
  }

  const found = search === '' ? [] : monsterNames.filter((name) => name.includes(search.toUpperCase())).slice(0, 6)
  return (
    <View>
      <View style={styles.stage}>
        <SpriteCanvas width={WIDTH} height={HEIGHT} sprites={sprites}>
          {numbers.map((number) => (
            <DamageNumber
              key={number.id}
              kind={number.kind}
              value={number.value}
              x={number.x}
              y={number.y}
              onDone={() => setNumbers((list) => list.filter((other) => other.id !== number.id))}
            />
          ))}
        </SpriteCanvas>
      </View>
      <Row label="Monster">
        <Stepper options={monsterNames} value={monster} onChange={setMonster} />
        <TextInput value={search} onChangeText={setSearch} placeholder="find" placeholderTextColor="#6b7088" style={styles.search} autoCapitalize="characters" />
        {found.map((name) => (
          <Chip key={name} text={name} onPress={() => { setMonster(name); setSearch('') }} />
        ))}
      </Row>
      <Row label="Action">
        <Choice options={monsterGroups} value={monsterGroup} onChange={(group) => { setMonsterGroup(group); restart() }} />
      </Row>
      <Row label="Facing">
        <Choice options={[0, 7]} value={monsterFacing} onChange={setMonsterFacing} />
        <Text style={styles.note}>0 front, 7 back and mirrored</Text>
      </Row>
      <Row label="Job">
        <Stepper options={jobNames} value={job} onChange={setJob} />
        <Choice options={['Male', 'Female'] as const} value={gender} onChange={setGender} />
      </Row>
      <Row label="Head">
        <Stepper options={headStyles} value={head} onChange={setHead} />
      </Row>
      <Row label="Action">
        <Choice options={PLAYER_GROUPS} value={playerGroup} onChange={(group) => { setPlayerGroup(group); restart() }} />
      </Row>
      <Row label="Facing">
        <Choice options={[0, 3, 4, 5]} value={playerFacing} onChange={setPlayerFacing} />
        <Text style={styles.note}>4 back, 5 mirrors 3</Text>
      </Row>
      <Row label="Play">
        <Chip text="Loop" active={loop} onPress={() => { setLoop(true); restart() }} />
        <Chip text="Once" active={!loop} onPress={() => { setLoop(false); restart() }} />
        <Chip text="Restart" onPress={restart} />
      </Row>
      <Row label="Frame">
        <Stepper options={FRAMES} value={frame} onChange={setFrame} />
        <Text style={styles.note}>-1 animates</Text>
      </Row>
      <Row label="Numbers">
        {DAMAGE_KINDS.map((kind) => (
          <Chip key={kind} text={kind} onPress={() => addNumber(kind)} />
        ))}
      </Row>
    </View>
  )
}

const styles = StyleSheet.create({
  stage: { width: WIDTH, height: HEIGHT, alignSelf: 'center', backgroundColor: '#6fa84a', borderRadius: 4, overflow: 'hidden' },
  viewerStage: { width: VIEWER.size, height: VIEWER.size, backgroundColor: '#23262c' },
  search: { width: 70, paddingHorizontal: 6, paddingVertical: 3, borderRadius: 4, color: '#ffffff', backgroundColor: '#14151c', fontSize: 12 },
  note: { color: '#9aa0b4', fontSize: 11 }
})
