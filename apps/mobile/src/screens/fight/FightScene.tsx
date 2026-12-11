import { placeOf, type Party } from '@ro-idle/game-core'
import { colors } from '../../ui/theme.ts'
import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { DamageNumber } from '../../render/DamageNumber.tsx'
import { SpriteCanvas, type SpriteSpec, spriteNowMs } from '../../render/SpriteCanvas.tsx'
import { gameStore, useGame } from '../../store/use-game.ts'
import { useVisualPreferences } from '../../ui/preferences.ts'
import { Background } from './Background.tsx'
import { fightLayout, monsterNameWidth } from './fight-layout.ts'
import { MEMBER_HEIGHT, SCENE_HEIGHT, SPRITE_SCALE, backgroundFor, monsterHeight } from './scene-layout.ts'
import { type Scene, monsterShown, poseAt } from './scene-model.ts'
import { bodySheetOf, headSheetOf, monsterSheetOf } from './sheets.ts'
import { useAppearances } from './use-appearances.ts'
import { coordinateAt } from '../../render/scene-motion.ts'
import { type Placement, meleeSpot, placeMember, standSpot } from './melee-stand.ts'
import { maximaOf } from './maxima.ts'
import { Minimap } from './Minimap.tsx'
import { Text } from '../../ui/Text.tsx'

/** Facing 4 is the back of a character: the party looks at the monsters, which face the viewer (0). */
const MEMBER_FACING = 4
const MONSTER_FACING = 0
const BAR_WIDTH = 48
/** A character that falls lies lower than where it stood; it is lifted this much so the whole body stays in the scene. */
const FALLEN_LIFT = 13
/** A monster's name starts this far below the top of its HP bar (the bar is 4 tall). */
const NAME_BELOW_BAR = 4
/** How long a monster walks in from the right edge to its slot. */
const WALK_IN_MS = 360
/** About one frame: the walk-in timer fires this long after the walk-in ends. */
const WALK_IN_MARGIN_MS = 16

/** The pose a character takes when no event is playing: sitting, walking, ready for a fight, or just standing. */
function restingGroup(party: Party, scene: Scene, nowMs: number): string {
  if (party.activity.kind === 'resting') return 'sit'
  if (party.activity.kind === 'travelling') return 'walk'
  return scene.monsters.some((one) => monsterShown(one, nowMs)) ? 'ready' : 'idle'
}

/**
 * The picture of a fight: monsters at the top facing the party, the party at the bottom seen from behind, small
 * HP bars over the monsters and damage numbers over whoever was hit. All of it follows the scene model, which
 * follows the event feed; the screen decides nothing about the fight.
 */
interface Props {
  party: Party
  width: number
  scene: Scene
  /** Counts the times the scene ended something by itself, so the picture is made again. */
  wakes: number
  /** Called when a damage number has faded out. */
  drop: (numberId: number) => void
}

/** Encounter clock updates alone must not rebuild sprite plans, paints or bars every frame. */
function samePicture(before: Props, after: Props): boolean {
  if (before.scene !== after.scene || before.wakes !== after.wakes || before.width !== after.width || before.drop !== after.drop ||
    before.party.id !== after.party.id || before.party.location !== after.party.location || before.party.activity.kind !== after.party.activity.kind ||
    before.party.members.length !== after.party.members.length) return false
  for (let at = 0; at < before.party.members.length; at++) if (before.party.members[at] !== after.party.members[at]) return false
  return true
}

export const FightScene = memo(function FightScene({ party, width, scene, wakes, drop }: Props) {
  const visuals = useVisualPreferences()
  const data = useGame((store) => store.data)
  const characters = useGame((store) => store.state.characters)
  const appearances = useAppearances(party.members)
  const inTown = party.activity.kind === 'restocking' || party.activity.kind === 'held'
  // Where each member stood at the last picture, and the walk taking it there: a melee walks once to its target.
  const placed = useRef<{ partyId: string; members: Map<string, Placement> }>({ partyId: party.id, members: new Map() })
  // Bumped when a walk-in ends, so the names hidden during it show up even if nothing else changes.
  const [walkedIn, setWalkedIn] = useState(0)
  // The minimap shows where the party is now: on the way, the last map it passed (not the one it set out from).
  const place = useGame((store) => {
    const current = store.state.parties[party.id]
    return current === undefined ? party.location : placeOf(current, store.state.clockMs)
  })

  const view = useMemo(() => {
    const nowMs = spriteNowMs()
    // Up to 12 a side in two rows, preserving the client's native pixel size.
    const layout = fightLayout(appearances.length, scene.monsters.length, width, SCENE_HEIGHT)
    const monsterAt = layout.monsters
    const memberAt = layout.players
    const rest = restingGroup(party, scene, nowMs)
    const sprites: SpriteSpec[] = []
    const names: { id: string; text: string; left: number; top: number }[] = []
    // The latest moment a monster still walking in reaches its slot; its name waits until then.
    let walkingUntil = 0
    const nameWidth = monsterNameWidth(scene.monsters.length, width)
    if (placed.current.partyId !== party.id) placed.current = { partyId: party.id, members: new Map() }
    const placements = new Map<string, Placement>()
    // How many melee attackers already stand at each monster, so the next takes the other side.
    const meleeOn = new Map<number, number>()
    const effectFor = (id: string, maxHp: number, direction: number, castUntilMs = 0): SpriteSpec['effect'] => {
      if (visuals.reduceAnimations) return undefined
      const hit = scene.numbers.findLast((number) => number.targetId === id && number.kind !== 'miss' && number.kind !== 'heal' && number.value > 0)
      return { hitAtMs: hit?.startedAtMs ?? -Infinity, heavy: hit?.critical === true || hit?.kind === 'critical' || (hit?.value ?? 0) >= maxHp * 0.2, direction, castUntilMs }
    }

    scene.monsters.forEach((monster, at) => {
      const spot = monsterAt[at]
      const mob = data.mob(monster.mobId)
      if (spot === undefined || mob === undefined || !monsterShown(monster, nowMs)) return
      const pose = poseAt(monster.pose, 'idle', nowMs)
      const barTop = -monsterHeight(mob.size) * spot.scale - 14
      const entry = monster.enteredAtMs
      const walking = !visuals.reduceAnimations && entry !== undefined && nowMs < entry + WALK_IN_MS
      if (walking) walkingUntil = Math.max(walkingUntil, entry + WALK_IN_MS)
      else if (monster.hp > 0) names.push({ id: monster.id, text: mob.name, left: Math.round(spot.x - nameWidth / 2), top: spot.y + barTop + NAME_BELOW_BAR })
      sprites.push({
        key: `monster-${monster.id}`,
        sheet: monsterSheetOf(mob.aegisName),
        label: mob.name,
        group: pose.group,
        facing: MONSTER_FACING,
        x: spot.x,
        y: spot.y,
        scale: SPRITE_SCALE * spot.scale,
        effect: effectFor(monster.id, monster.maxHp, 1),
        ...(monster.hp > 0 ? { bars: { hp: monster.hp, maxHp: monster.maxHp, top: barTop, width: BAR_WIDTH } } : {}),
        startedAtMs: pose.startedAtMs,
        ...(walking ? {
          motion: { startedAtMs: entry, attackAtMs: entry + WALK_IN_MS, returnAtMs: entry + WALK_IN_MS, untilMs: entry + WALK_IN_MS, fromX: width + 36 + at * 12, fromY: spot.y, targetX: spot.x, targetY: spot.y },
          walkFacing: 2
        } : {}),
        ...(pose.durationMs === null ? {} : { durationMs: pose.durationMs })
      })
    })

    appearances.forEach((who, at) => {
      const spot = memberAt[at]
      if (spot === undefined) return
      const pose = poseAt(scene.members[who.id]?.pose ?? null, rest, nowMs)
      const member = scene.members[who.id]
      const state = gameStore.getState().state
      const character = state.characters[who.id]
      const maxima = character ? maximaOf(character, state, data) : null
      const targetIndex = scene.monsters.findIndex((one) => one.id === member?.targetId)
      const targetMonster = scene.monsters[targetIndex]
      const targetSlot = monsterAt[targetIndex]
      const engaged = member?.melee === true && targetMonster !== undefined && targetSlot !== undefined && targetMonster.hp > 0 && monsterShown(targetMonster, nowMs)
      let target: { x: number; y: number } | undefined
      if (engaged) {
        const order = meleeOn.get(targetIndex) ?? 0
        meleeOn.set(targetIndex, order + 1)
        target = meleeSpot(targetSlot, spot, order)
      }
      const before = placed.current.members.get(who.id)
      const stand = standSpot({ home: spot, target, previous: before?.stand, fighting: party.activity.kind === 'fighting', dead: pose.group === 'die', reduce: visuals.reduceAnimations })
      const placement = placeMember(before, stand, nowMs, visuals.reduceAnimations)
      placements.set(who.id, placement)
      const motion = placement.motion
      sprites.push({
        key: `member-${who.id}`,
        sheet: bodySheetOf(who.job, who.gender, who.clothesColor),
        head: headSheetOf(who.hairStyle, who.gender, who.hairColor),
        label: who.job,
        group: pose.group,
        // Walks face the way they go (2 left, 6 right); the swing itself faces the monsters.
        facing: party.activity.kind === 'travelling' ? 6 : MEMBER_FACING,
        ...(motion ? { motion, walkFacing: motion.targetX < motion.fromX ? 2 : 6 } : {}),
        x: placement.stand.x,
        y: pose.group === 'die' ? placement.stand.y - FALLEN_LIFT * spot.scale : placement.stand.y,
        scale: SPRITE_SCALE * spot.scale,
        effect: effectFor(who.id, maxima?.maxHp ?? 1, -1, member?.pose?.group === 'cast' ? member.pose.untilMs : 0),
        ...(character && maxima ? { bars: { hp: member?.hp ?? character.hp, maxHp: maxima.maxHp, sp: member?.sp ?? character.sp, maxSp: maxima.maxSp, top: -MEMBER_HEIGHT * spot.scale - 12, width: 34 } } : {}),
        startedAtMs: pose.startedAtMs,
        ...(pose.durationMs === null ? {} : { durationMs: pose.durationMs })
      })
    })
    placed.current.members = placements
    return { sprites, monsterAt, memberAt, names, nameWidth, walkingUntil }
    // `walkedIn` only asks for the picture again once a walk-in is over.
  }, [scene, wakes, party, appearances, width, data, characters, visuals.reduceAnimations, walkedIn])

  // A frame's margin past the end; if the sprite clock still says walking when it fires, the bump draws the picture
  // again with the same `walkingUntil` and this arms once more (it depends on `walkedIn` too).
  useEffect(() => {
    if (view.walkingUntil === 0) return
    const timer = setTimeout(() => setWalkedIn((count) => count + 1), Math.max(0, view.walkingUntil - spriteNowMs()) + WALK_IN_MARGIN_MS)
    return () => clearTimeout(timer)
  }, [view.walkingUntil, walkedIn])

  /** Where a number over a combatant starts: above the head, a little to either side so neighbours do not stack. */
  const numberSpot = (targetId: string, numberId: number, hitAtMs: number): { x: number; y: number } | null => {
    const jitter = ((numberId % 3) - 1) * 14
    const sprite = view.sprites.find((one) => one.key === `monster-${targetId}` || one.key === `member-${targetId}`)
    const motion = sprite?.motion
    const x = sprite && motion ? coordinateAt(sprite.x, motion.fromX, motion.targetX, motion, hitAtMs) : sprite?.x
    const y = sprite && motion ? coordinateAt(sprite.y, motion.fromY, motion.targetY, motion, hitAtMs) : sprite?.y
    const at = scene.monsters.findIndex((one) => one.id === targetId)
    if (at >= 0) {
      const spot = view.monsterAt[at]
      const mob = data.mob(scene.monsters[at]?.mobId ?? 0)
      return spot === undefined ? null : { x: (x ?? spot.x) + jitter, y: (y ?? spot.y) - monsterHeight(mob?.size ?? 'Medium') * spot.scale - 6 }
    }
    const memberAt = appearances.findIndex((one) => one.id === targetId)
    const spot = view.memberAt[memberAt]
    return spot === undefined ? null : { x: (x ?? spot.x) + jitter, y: (y ?? spot.y) - MEMBER_HEIGHT * spot.scale * 0.7 }
  }

  return (
    <View style={[styles.scene, { width, height: SCENE_HEIGHT, backgroundColor: backgroundFor(party.location, inTown) }]}>
      <Background map={party.location} width={width} height={SCENE_HEIGHT} travelling={party.activity.kind === 'travelling' && !visuals.reduceAnimations} />
      <SpriteCanvas width={width} height={SCENE_HEIGHT} sprites={visuals.reduceAnimations ? view.sprites.map((sprite) => ({ ...sprite, frame: 0 })) : view.sprites}>
        {visuals.damageNumbers && !visuals.reduceAnimations ? scene.numbers.map((number) => {
          const spot = numberSpot(number.targetId, number.id, number.startedAtMs)
          return spot === null ? null : <DamageNumber key={number.id} kind={number.kind} value={number.value} x={spot.x} y={spot.y} onDone={() => drop(number.id)} />
        }) : null}
      </SpriteCanvas>
      {view.names.map((one) => (
        <View key={one.id} testID={`monster-name-${one.id}`} pointerEvents="none" style={[styles.name, { left: one.left, top: one.top, width: view.nameWidth }]}>
          <Text kind="small" tone="onDark" numberOfLines={1} style={styles.nameText}>{one.text}</Text>
        </View>
      ))}
      <Minimap map={place} />
    </View>
  )
}, samePicture)

const styles = StyleSheet.create({
  name: { position: 'absolute', alignItems: 'center' },
  nameText: { textAlign: 'center' },
  scene: { overflow: 'hidden', borderTopWidth: 2, borderBottomWidth: 2, borderColor: colors.sceneBorder }
})
