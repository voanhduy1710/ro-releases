import { placeOf, type Party } from '@ro-idle/game-core'
import { colors } from '../../ui/theme.ts'
import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { DamageNumber } from '../../render/DamageNumber.tsx'
import { SpriteCanvas, type SpriteSpec, spriteNowMs } from '../../render/SpriteCanvas.tsx'
import { gameStore, useGame } from '../../store/use-game.ts'
import { useVisualPreferences } from '../../ui/preferences.ts'
import { Background } from './Background.tsx'
import { MEMBER_HEIGHT, SCENE_HEIGHT, SPRITE_SCALE, backgroundFor } from './scene-layout.ts'
import { staysAtRange } from './scene-context.ts'
import { downMembers, shownHp } from './member-view.ts'
import { NUMBER_HOLD_MAX_MS, type Pose, type Scene, memberPose, monsterShown, poseAt } from './scene-model.ts'
import { bodySheetOf, headSheetOf, monsterSheetOf } from './sheets.ts'
import { useAppearances } from './use-appearances.ts'
import { coordinateAt } from '../../render/scene-motion.ts'
import { type Placement, drawnSpot, placeMember } from './melee-stand.ts'
import { arrangeFight } from './stage.ts'
import { extentOf, fitMonster } from './monster-size.ts'
import { maximaOf } from './maxima.ts'
import { Minimap } from './Minimap.tsx'
import { Text } from '../../ui/Text.tsx'

/**
 * The party on the left looks right (6: in a fight the client's own picture of this side is turned toward the viewer),
 * the monsters on the right look left and toward the viewer (0). Whoever stands on the far side of its opponent looks
 * back: a member 0, a monster 7.
 */
const MEMBER_FACING = { right: 6, left: 0 }
const MONSTER_FACING = { left: 0, right: 7 }
const BAR_WIDTH = 48
/** A character that falls lies lower than where it stood; it is lifted this much so the whole body stays in the scene. */
const FALLEN_LIFT = 13
/** A monster's name starts this far below the top of its HP bar (the bar is 4 tall). */
const NAME_BELOW_BAR = 4
const NAME_WIDTH = 96
const NAME_HEIGHT = 16
/** The bar of a monster is this far above its head, with the name between the two. */
const BAR_ABOVE = 22
/** Damage numbers start at least this far inside the picture, so they are readable while they rise. */
const NUMBER_EDGE = { side: 26, top: 58 }
/** Monsters come in from this far beyond the right edge, a little brisker than a fighter walks. */
const ENTRY_PX = 40
const ENTRY_PX_PER_MS = 0.5
/** A monster that goes for an archer or a caster takes the time the fight gives it, but never longer than this. */
const ENTRY_MAX_MS = 2400
/** A monster that reaches further than this many cells shoots from its place (the game's own front line, 3 cells). */
const MELEE_CELLS = 3
/** About one frame: the timer for the end of a walk fires this long after it. */
const WALK_IN_MARGIN_MS = 16

/**
 * A swing that began while its member is still walking up plays on arrival instead (the walk frames would hide it):
 * start at max(event, arrival), same length. Display only; other poses are left as they are.
 */
function afterWalk(pose: Pose | null, arriveAtMs: number | undefined): Pose | null {
  if (pose === null || arriveAtMs === undefined || !pose.group.startsWith('attack') || pose.startedAtMs >= arriveAtMs) return pose
  return { ...pose, startedAtMs: arriveAtMs, untilMs: pose.untilMs + (arriveAtMs - pose.startedAtMs) }
}

/** The pose a character takes when no event is playing: sitting, walking, ready for a fight, or just standing. */
function restingGroup(party: Party, scene: Scene, nowMs: number): string {
  if (party.activity.kind === 'resting') return 'sit'
  if (party.activity.kind === 'travelling') return 'walk'
  return scene.monsters.some((one) => monsterShown(one, nowMs)) ? 'ready' : 'idle'
}

/** Everything the picture remembers from the last time it was made, for one party. */
interface Memory {
  partyId: string
  /** Where each member and monster stood, and the walk taking it there. */
  members: Map<string, Placement>
  monsters: Map<string, Placement & { enteredAtMs: number | undefined }>
  /** When each number is shown; a first hit's number waits for its walking member to arrive. */
  shownAt: Map<number, number>
  /** A swing moved to the end of its member's walk keeps that time after the walk is dropped. */
  swings: Map<string, { from: Pose; held: Pose }>
}
const nothingYet = (partyId: string): Memory => ({ partyId, members: new Map(), monsters: new Map(), shownAt: new Map(), swings: new Map() })

/**
 * The picture of a fight: the party on the left and the monsters on the right, facing each other (`stage.ts`), small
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
  // From the party the store holds now: `party` can be an older one, as a fight's own updates do not come in here.
  const down = useGame((store) => downMembers(store.state.parties[party.id] ?? party, store.state.characters))
  const inTown = party.activity.kind === 'restocking' || party.activity.kind === 'held'
  const placed = useRef<Memory>(nothingYet(party.id))
  // Bumped when something above is due, so the picture is made again even if nothing else changes.
  const [walkedIn, setWalkedIn] = useState(0)
  // The minimap shows where the party is now: on the way, the last map it passed (not the one it set out from).
  const place = useGame((store) => {
    const current = store.state.parties[party.id]
    return current === undefined ? party.location : placeOf(current, store.state.clockMs)
  })

  const view = useMemo(() => {
    const nowMs = spriteNowMs()
    // A party called away in the middle of a fight leaves its monsters behind: no event tells the scene.
    const monsters = party.activity.kind === 'fighting' ? scene.monsters : scene.monsters.filter((one) => one.hp <= 0)
    const rest = restingGroup(party, scene, nowMs)
    const sprites: SpriteSpec[] = []
    const names: { id: string; text: string; left: number; top: number }[] = []
    if (placed.current.partyId !== party.id) placed.current = nothingYet(party.id)
    const swings = new Map<string, { from: Pose; held: Pose }>()
    const placements = new Map<string, Placement>()
    // Where each member stands (and walks) first: its swing and its first hit's number wait for the walk to end.
    const state = gameStore.getState().state
    const downIds = new Set(down.split(','))
    const poseOf = (id: string): Pose | null => memberPose(scene.members[id], downIds.has(id))
    const isDead = (id: string): boolean => poseAt(poseOf(id), rest, nowMs).group === 'die'
    const isStriking = (id: string): boolean => {
      const pose = poseOf(id)
      const kept = placed.current.swings.get(id)
      return pose !== null && pose.group.startsWith('attack') && nowMs < (kept?.from === pose ? kept.held : pose).untilMs
    }
    const before = new Map<string, { x: number; y: number }>()
    for (const who of appearances) {
      const last = placed.current.members.get(who.id)
      // A member that falls mid-walk lies where it was drawn, not at the spot it was walking to.
      if (last !== undefined) before.set(who.id, isDead(who.id) ? drawnSpot(last, nowMs) : last.stand)
    }
    const monstersBefore = new Map<string, { x: number; y: number }>()
    for (const one of monsters) {
      const last = placed.current.monsters.get(one.id)
      // Ids start again at m1 in every fight: the time it came in tells two monsters apart.
      if (last !== undefined && last.enteredAtMs === one.enteredAtMs) monstersBefore.set(one.id, one.hp > 0 ? last.stand : drawnSpot(last, nowMs))
    }
    const roles = appearances.map((who) => {
      const character = state.characters[who.id]
      return scene.members[who.id]?.melee ?? (character !== undefined && !staysAtRange(character, state, data))
    })
    const fits = new Map(monsters.map((one) => [one.id, fitMonster(extentOf(monsterSheetOf(data.mob(one.mobId)?.aegisName ?? '')?.json ?? null), width)]))
    const stage = arrangeFight({
      width,
      height: SCENE_HEIGHT,
      // Reduce animations: nobody walks, so everyone stays home.
      fighting: party.activity.kind === 'fighting' && !visuals.reduceAnimations,
      members: appearances.map((who, at) => ({ id: who.id, ranged: roles[at] !== true, targetId: scene.members[who.id]?.targetId ?? null, dead: isDead(who.id), striking: isStriking(who.id) })),
      monsters: monsters.map((one) => {
        const mob = data.mob(one.mobId)
        const shown = monsterShown(one, nowMs)
        return { id: one.id, fit: fits.get(one.id)!, living: one.hp > 0 && shown, falling: one.hp <= 0 && shown, targetId: one.targetId ?? null, walksUp: mob !== undefined && mob.behavior.canMove && mob.attackRange <= MELEE_CELLS }
      }),
      focusId: scene.focusId ?? null,
      before: { members: before, monsters: monstersBefore }
    })
    const monstersPlaced = new Map<string, Placement & { enteredAtMs: number | undefined }>()
    for (const [at, one] of monsters.entries()) {
      const stand = stage.monsters.get(one.id)!
      const last = monstersBefore.has(one.id) ? placed.current.monsters.get(one.id) : undefined
      let placement = placeMember(last, stand, nowMs, visuals.reduceAnimations)
      if (last === undefined && one.enteredAtMs !== undefined && one.hp > 0) {
        // Just come in: it walks from beyond the right edge, one behind the other. Only a party without anybody in front
        // sees it come slowly; a fighter would have to wait for it.
        const edge = { stand: { x: width + ENTRY_PX + at * 12, y: stand.y } }
        const distance = edge.stand.x - stand.x
        const walkMs = roles.includes(true) ? 0 : Math.min(ENTRY_MAX_MS, one.walkMs ?? 0)
        const entry = placeMember(edge, stand, one.enteredAtMs, visuals.reduceAnimations, Math.min(ENTRY_PX_PER_MS, walkMs > 0 ? distance / walkMs : Infinity))
        placement = entry.motion !== undefined && entry.motion.untilMs > nowMs ? entry : { stand: entry.stand }
      }
      monstersPlaced.set(one.id, { ...placement, enteredAtMs: one.enteredAtMs })
    }
    placed.current.monsters = monstersPlaced
    /** When a member can strike: it has arrived, and so has the monster it goes for. */
    const readyAtMs = (id: string): number | undefined => {
      const target = placements.get(id)?.motion?.untilMs ?? 0
      const monster = scene.members[id]?.melee === true ? monstersPlaced.get(scene.members[id]?.targetId ?? '')?.motion?.untilMs ?? 0 : 0
      return Math.max(target, monster) || undefined
    }
    for (const who of appearances) placements.set(who.id, placeMember(placed.current.members.get(who.id), stage.members.get(who.id)!, nowMs, visuals.reduceAnimations))
    placed.current.members = placements
    // A number seen for the first time while its member walks up is shown on arrival (at most NUMBER_HOLD_MAX_MS
    // late), then keeps that time. No walk (reduce animations, a swing in place): shown at once.
    const shownAt = new Map<number, number>()
    for (const number of scene.numbers) {
      const known = placed.current.shownAt.get(number.id)
      const from = number.sourceId ?? ''
      const readyMs = readyAtMs(from) ?? monstersPlaced.get(from)?.motion?.untilMs ?? 0
      const held = readyMs > number.startedAtMs ? Math.min(readyMs, number.startedAtMs + NUMBER_HOLD_MAX_MS) : number.startedAtMs
      shownAt.set(number.id, known ?? held)
    }
    placed.current.shownAt = shownAt
    const shownOf = (number: { id: number; startedAtMs: number }): number => shownAt.get(number.id) ?? number.startedAtMs
    // The next moment the picture changes by itself: a walk ends, a held swing or number starts or ends.
    let settleAtMs = Infinity
    const settleAt = (ms: number) => { if (ms > nowMs && ms < settleAtMs) settleAtMs = ms }
    for (const at of shownAt.values()) settleAt(at)
    const effectFor = (id: string, maxHp: number, direction: number, castUntilMs = 0): SpriteSpec['effect'] => {
      if (visuals.reduceAnimations) return undefined
      const hit = scene.numbers.findLast((number) => number.targetId === id && number.kind !== 'miss' && number.kind !== 'heal' && number.value > 0)
      return { hitAtMs: hit === undefined ? -Infinity : shownOf(hit), heavy: hit?.critical === true || hit?.kind === 'critical' || (hit?.value ?? 0) >= maxHp * 0.2, direction, castUntilMs }
    }

    // A swing that waits for the end of a walk; it keeps that time when the walk is over and dropped.
    const swingOf = (id: string, raw: Pose | null, readyMs: number | undefined): Pose | null => {
      const kept = placed.current.swings.get(id)
      const held = kept !== undefined && kept.from === raw ? kept.held : afterWalk(raw, readyMs)
      if (held !== null && raw !== null && held !== raw) {
        swings.set(id, { from: raw, held })
        settleAt(held.startedAtMs)
        settleAt(held.untilMs)
      }
      return held
    }

    monsters.forEach((monster) => {
      const spot = stage.monsters.get(monster.id)
      const mob = data.mob(monster.mobId)
      if (spot === undefined || mob === undefined || !monsterShown(monster, nowMs)) return
      const motion = monstersPlaced.get(monster.id)?.motion
      const pose = poseAt(swingOf(monster.id, monster.pose, motion?.untilMs), 'idle', nowMs)
      const fit = fits.get(monster.id)!
      const barTop = -Math.round(fit.top) - BAR_ABOVE
      if (motion !== undefined) settleAt(motion.untilMs)
      else if (monster.hp > 0) {
        const name = { id: monster.id, text: mob.name, left: Math.round(Math.max(0, Math.min(width - NAME_WIDTH, spot.x - NAME_WIDTH / 2))), top: spot.y + barTop + NAME_BELOW_BAR }
        // Two monsters of a kind close together share one name; two kinds would print over each other, so one gives way.
        const covered = (): (typeof names)[number] | undefined => names.find((one) => Math.abs(one.left - name.left) < NAME_WIDTH * 0.6 && Math.abs(one.top - name.top) < NAME_HEIGHT - 3)
        const other = covered()
        if (other !== undefined && other.text !== name.text) name.top = other.top - NAME_HEIGHT >= 0 && other.top >= name.top ? other.top - NAME_HEIGHT : other.top + NAME_HEIGHT
        if (covered() === undefined) names.push(name)
      }
      sprites.push({
        key: `monster-${monster.id}`,
        sheet: monsterSheetOf(mob.aegisName),
        label: mob.name,
        group: pose.group,
        facing: spot.facesRight ? MONSTER_FACING.right : MONSTER_FACING.left,
        x: spot.x,
        y: spot.y,
        scale: SPRITE_SCALE * fit.scale,
        effect: effectFor(monster.id, monster.maxHp, spot.facesRight ? -1 : 1),
        ...(monster.hp > 0 ? { bars: { hp: monster.hp, maxHp: monster.maxHp, top: barTop, width: BAR_WIDTH } } : {}),
        startedAtMs: pose.startedAtMs,
        ...(motion ? { motion, walkFacing: motion.targetX > motion.fromX ? MONSTER_FACING.right : MONSTER_FACING.left } : {}),
        ...(pose.durationMs === null ? {} : { durationMs: pose.durationMs })
      })
    })

    appearances.forEach((who) => {
      const spot = stage.members.get(who.id)
      const placement = placements.get(who.id)
      if (spot === undefined || placement === undefined) return
      const member = scene.members[who.id]
      const motion = placement.motion
      if (motion !== undefined) settleAt(motion.untilMs)
      // Whoever strikes the last blow walks home when that blow is over.
      if (isStriking(who.id)) settleAt(member?.pose?.untilMs ?? 0)
      const held = swingOf(who.id, poseOf(who.id), readyAtMs(who.id))
      const pose = poseAt(held, rest, nowMs)
      const character = state.characters[who.id]
      const maxima = character ? maximaOf(character, state, data) : null
      sprites.push({
        key: `member-${who.id}`,
        sheet: bodySheetOf(who.job, who.gender, who.clothesColor),
        head: headSheetOf(who.hairStyle, who.gender, who.hairColor),
        label: who.job,
        group: pose.group,
        // Walks face the way they go (2 left, 6 right); the swing itself faces the target.
        facing: spot.facesLeft ? MEMBER_FACING.left : MEMBER_FACING.right,
        ...(motion ? { motion, walkFacing: motion.targetX < motion.fromX ? 2 : 6 } : {}),
        x: placement.stand.x,
        y: pose.group === 'die' ? placement.stand.y - FALLEN_LIFT : placement.stand.y,
        scale: SPRITE_SCALE,
        effect: effectFor(who.id, maxima?.maxHp ?? 1, spot.facesLeft ? 1 : -1, member?.pose?.group === 'cast' ? member.pose.untilMs : 0),
        ...(character && maxima ? { bars: { hp: shownHp(character, member?.hp, downIds.has(who.id)), maxHp: maxima.maxHp, sp: member?.sp ?? character.sp, maxSp: maxima.maxSp, top: -MEMBER_HEIGHT - 12, width: 34 } } : {}),
        startedAtMs: pose.startedAtMs,
        ...(pose.durationMs === null ? {} : { durationMs: pose.durationMs })
      })
    })
    placed.current.swings = swings
    return { sprites, stage, fits, names, settleAtMs: settleAtMs === Infinity ? 0 : settleAtMs, nowMs, shownAt }
    // `walkedIn` only asks for the picture again once a walk is over.
  }, [scene, wakes, party, down, appearances, width, data, characters, visuals.reduceAnimations, walkedIn])

  // A walk ending, a held swing or a number: the picture is made again a frame past the moment it is due. If the sprite
  // clock has not reached it when the timer fires, the same moment comes back and this arms once more.
  useEffect(() => {
    if (view.settleAtMs === 0) return
    const timer = setTimeout(() => setWalkedIn((count) => count + 1), Math.max(0, view.settleAtMs - spriteNowMs()) + WALK_IN_MARGIN_MS)
    return () => clearTimeout(timer)
  }, [view.settleAtMs, walkedIn])

  /** Where a number over a combatant starts: above the head, a little to either side so neighbours do not stack. */
  const numberSpot = (targetId: string, numberId: number, hitAtMs: number): { x: number; y: number } | null => {
    const jitter = ((numberId % 3) - 1) * 14
    const sprite = view.sprites.find((one) => one.key === `monster-${targetId}` || one.key === `member-${targetId}`)
    const motion = sprite?.motion
    const x = sprite && motion ? coordinateAt(sprite.x, motion.fromX, motion.targetX, motion, hitAtMs) : sprite?.x
    const y = sprite && motion ? coordinateAt(sprite.y, motion.fromY, motion.targetY, motion, hitAtMs) : sprite?.y
    const spot = view.stage.monsters.get(targetId) ?? view.stage.members.get(targetId)
    if (spot === undefined) return null
    const above = (view.fits.get(targetId)?.top ?? MEMBER_HEIGHT * 0.7 - 6) + 6
    return {
      x: Math.max(NUMBER_EDGE.side, Math.min(width - NUMBER_EDGE.side, (x ?? spot.x) + jitter)),
      y: Math.max(NUMBER_EDGE.top, (y ?? spot.y) - above)
    }
  }

  return (
    <View style={[styles.scene, { width, height: SCENE_HEIGHT, backgroundColor: backgroundFor(party.location, inTown) }]}>
      <Background map={party.location} width={width} height={SCENE_HEIGHT} travelling={party.activity.kind === 'travelling' && !visuals.reduceAnimations} />
      <SpriteCanvas width={width} height={SCENE_HEIGHT} sprites={visuals.reduceAnimations ? view.sprites.map((sprite) => ({ ...sprite, frame: 0 })) : view.sprites}>
        {visuals.damageNumbers && !visuals.reduceAnimations ? scene.numbers.map((number) => {
          const shown = view.shownAt.get(number.id) ?? number.startedAtMs
          if (shown > view.nowMs) return null
          const spot = numberSpot(number.targetId, number.id, shown)
          return spot === null ? null : <DamageNumber key={number.id} kind={number.kind} value={number.value} x={spot.x} y={spot.y} onDone={() => drop(number.id)} />
        }) : null}
      </SpriteCanvas>
      {view.names.map((one) => (
        <View key={one.id} testID={`monster-name-${one.id}`} pointerEvents="none" style={[styles.name, { left: one.left, top: one.top, width: NAME_WIDTH }]}>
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
