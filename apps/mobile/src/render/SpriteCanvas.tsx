import {
  BlendMode,
  Canvas,
  FilterMode,
  MipmapMode,
  Picture,
  PaintStyle,
  type SkCanvas,
  type SkImage,
  type SkPaint,
  Skia,
  createPicture,
  useClock
} from '@shopify/react-native-skia'
import { type ReactNode, useMemo, useState } from 'react'
import { Image, Platform, StyleSheet, View } from 'react-native'
import { useDerivedValue } from 'react-native-reanimated'
import type { SheetRef } from '../data/asset-lookup.ts'
import { Placeholder } from './Placeholder.tsx'
import { type Box, type CompiledSprite, type DrawOp, planSprite } from './draw-list.ts'
import { type PlayMode, frameIndexOf } from './sheet-math.ts'
import { spriteCache, useSheetImages } from './sprite-cache.ts'
import { useSrgbBuffer } from './use-srgb-buffer.ts'
import { barFraction, hpColor, coordinateAt, knockbackAt, type SpriteMotion } from './scene-motion.ts'
import { spriteNowMs } from './sprite-clock.ts'

/** The clock sprite animations are timed on. Pass `spriteNowMs()` as `startedAtMs` to start an action now. */
export { spriteNowMs } from './sprite-clock.ts'

/** One sprite in a scene. */
export interface SpriteSpec {
  effect?: { hitAtMs: number; heavy: boolean; direction: number; castUntilMs: number } | undefined
  bars?: { hp: number; maxHp: number; sp?: number; maxSp?: number; top: number; width: number }
  motion?: SpriteMotion
  /** Facing used for walking to the target; returning uses its opposite. */
  walkFacing?: number
  /** Stable name within the scene, e.g. the combatant's id. */
  key: string
  /** Monster or body sheet from `assetIndex`; null when there is no art, which shows the placeholder. */
  sheet: SheetRef | null
  /** Head sheet to join onto a body. */
  head?: SheetRef | null
  /** Name shown on the placeholder. */
  label: string
  /** `idle`, `attack`, `hurt`, `die`, … — falls back to `idle` when the sheet lacks it. */
  group: string
  /** 0 = toward the viewer, clockwise from above. Monsters have 0 and 7, players 0, 3, 4, 5. */
  facing: number
  /** Where the feet stand, in points from the canvas's top left. */
  x: number
  y: number
  /** Size multiplier; 1 draws one sheet pixel per point. */
  scale?: number
  /** When the action began, on the `spriteNowMs()` clock. */
  startedAtMs: number
  /** Stretches one pass of the action to this length (an attack plays in the attacker's swing time). */
  durationMs?: number
  /** Defaults to looping for idle, walk, sit and ready, and to playing once for the rest. */
  mode?: PlayMode
  /** Shows this frame and does not animate. */
  frame?: number
}

export interface SpriteCanvasProps {
  width: number
  height: number
  sprites: readonly SpriteSpec[]
  /** Drawn over the sprites in the same box: damage numbers, HP bars. */
  children?: ReactNode
}

/** A `DrawOp` with its sheet image and paint attached, as the drawing worklet reads it. */
interface ReadyOp {
  flashPaint: SkPaint
  image: SkImage
  paint: SkPaint
  src: Box
  dst: Box
  x: number
  y: number
  rotationDeg: number
  scaleX: number
  scaleY: number
}

interface ReadySprite {
  effect: SpriteSpec['effect'] | null
  bars: ReadyBar[]
  motion: SpriteMotion | null
  walkFrames: ReadyOp[][]
  returnFrames: ReadyOp[][]
  walkDelayMs: number
  frames: ReadyOp[][]
  delayMs: number
  mode: PlayMode
  durationMs: number | null
  startedAtMs: number
  /** A fixed frame to show, or -1 to animate. */
  frozenFrame: number
  x: number
  y: number
  scale: number
}

interface ReadyBar {
  track: Box
  fill: Box
  paint: SkPaint
}

const barTrackPaint = Skia.Paint()
barTrackPaint.setColor(Skia.Color('#182338'))
const barPaints = new Map<string, SkPaint>()
const castPaint = Skia.Paint()
castPaint.setColor(Skia.Color('#b9dcff'))
castPaint.setStyle(PaintStyle.Stroke)
castPaint.setStrokeWidth(1)
const castOuter = { x: -23, y: -7, width: 46, height: 14 }
const castInner = { x: -17, y: -5, width: 34, height: 10 }
const flashPaints = new Map<number, SkPaint>()
function flashPaintFor(alpha: number): SkPaint {
  let paint = flashPaints.get(alpha)
  if (!paint) {
    paint = Skia.Paint()
    paint.setAlphaf(alpha)
    paint.setColorFilter(Skia.ColorFilter.MakeBlend(Skia.Color('#fff2cb'), BlendMode.SrcATop))
    flashPaints.set(alpha, paint)
  }
  return paint
}
function barPaint(color: string): SkPaint {
  let paint = barPaints.get(color)
  if (!paint) {
    paint = Skia.Paint()
    paint.setColor(Skia.Color(color))
    barPaints.set(color, paint)
  }
  return paint
}

function readyBars(bars: SpriteSpec['bars']): ReadyBar[] {
  if (!bars) return []
  const make = (value: number, max: number, top: number, color: string): ReadyBar => ({
    track: { x: -bars.width / 2, y: top, width: bars.width, height: 4 },
    fill: { x: -bars.width / 2 + 1, y: top + 1, width: Math.round((bars.width - 2) * barFraction(value, max)), height: 2 },
    paint: barPaint(color)
  })
  const result = [make(bars.hp, bars.maxHp, bars.top, hpColor(barFraction(bars.hp, bars.maxHp)))]
  if (bars.sp !== undefined) result.push(make(bars.sp, bars.maxSp ?? 0, bars.top + 5, '#4e9ef6'))
  return result
}

/**
 * An image with an odd width is centred half a pixel off the grid, so every screen pixel's centre falls exactly
 * on the line between two of the image's pixels and the graphics chip decides which one it shows. Moving the
 * image this small part of a pixel settles it the same way everywhere: the image starts on the pixel to the right
 * of (and below) the half, mirrored or not.
 */
const TIE_NUDGE = 0.01

/** One paint per distinct tint, made on first use and kept: there are only a handful across all sheets. */
const paints = new Map<string, SkPaint>()

function paintFor(tint: DrawOp['tint']): SkPaint {
  const key = tint.join(',')
  const known = paints.get(key)
  if (known) return known
  const [red, green, blue, alpha] = tint
  const paint = Skia.Paint()
  paint.setAlphaf(alpha)
  if (red !== 1 || green !== 1 || blue !== 1) {
    const byte = (value: number): number => Math.round(value * 255)
    const colour = Skia.Color('rgb(' + byte(red) + ', ' + byte(green) + ', ' + byte(blue) + ')')
    paint.setColorFilter(Skia.ColorFilter.MakeBlend(colour, BlendMode.Modulate))
  }
  paints.set(key, paint)
  return paint
}

/** The frames last built for a compiled action, with the images they were built for. */
const builtFrames = new WeakMap<CompiledSprite, { body: SkImage; head: SkImage | null; frames: ReadyOp[][] }>()

/**
 * Attaches images and paints to a compiled action's draw list. Built once per action and kept, so a re-render
 * caused by one sprite changing hands every other sprite the same frame lists as before.
 */
function readyFrames(compiled: CompiledSprite, body: SkImage, head: SkImage | null): ReadyOp[][] {
  const built = builtFrames.get(compiled)
  if (built && built.body === body && built.head === head) return built.frames
  const frames = compiled.frames.map((ops) =>
    ops.flatMap((op): ReadyOp[] => {
      const image = op.from === 'body' ? body : head
      if (image === null) return []
      const { from: _from, tint, dst, ...placed } = op
      return [{ ...placed, dst: { ...dst, x: dst.x - TIE_NUDGE, y: dst.y - TIE_NUDGE }, image, paint: paintFor(tint), flashPaint: flashPaintFor(tint[3]) }]
    })
  )
  builtFrames.set(compiled, { body, head, frames })
  return frames
}

/** Older extracted sheets keep fewer directions. Keep their walk action until art is re-extracted. */
function planFacing(sprite: SpriteSpec, group: string, facing: number) {
  const source = { sheet: sprite.sheet?.json ?? null, head: sprite.head?.json ?? null, label: sprite.label, group, facing }
  const plan = planSprite(source)
  if (plan.kind !== 'placeholder' || (facing !== 2 && facing !== 6)) return plan
  return planSprite({ ...source, facing: sprite.sheet?.json.kind === 'monster' ? 0 : facing === 6 ? 5 : 3 })
}

/** The sprites that can be drawn now, and those that show the placeholder. Lower sprites draw over higher ones. */
function readySprites(sprites: readonly SpriteSpec[]): { ready: ReadySprite[]; missing: SpriteSpec[] } {
  const drawn: ReadySprite[] = []
  const placeholders: SpriteSpec[] = []
  for (const sprite of [...sprites].sort((a, b) => a.y - b.y)) {
    const plan = planFacing(sprite, sprite.group, sprite.facing)
    if (plan.kind === 'placeholder' || (sprite.sheet && spriteCache.state(sprite.sheet) === 'failed')) {
      placeholders.push(sprite)
      continue
    }
    const body = sprite.sheet ? spriteCache.get(sprite.sheet) : null
    const head = sprite.head ? spriteCache.get(sprite.head) : null
    // Still loading: nothing is drawn for a moment, then the cache re-renders this component.
    if (body === null) continue
    const frames = readyFrames(plan.compiled, body, head)
    const walk = planFacing(sprite, 'walk', sprite.walkFacing ?? sprite.facing)
    const back = planFacing(sprite, 'walk', ((sprite.walkFacing ?? sprite.facing) + 4) % 8)
    drawn.push({
      effect: sprite.effect ?? null,
      bars: readyBars(sprite.bars),
      motion: sprite.motion ?? null,
      walkFrames: walk.kind === 'placeholder' ? frames : readyFrames(walk.compiled, body, head),
      returnFrames: back.kind === 'placeholder' ? frames : readyFrames(back.compiled, body, head),
      walkDelayMs: walk.kind === 'placeholder' ? 100 : walk.compiled.delayMs,
      frames,
      delayMs: plan.compiled.delayMs,
      mode: sprite.mode ?? plan.compiled.mode,
      durationMs: sprite.durationMs ?? null,
      startedAtMs: sprite.startedAtMs,
      frozenFrame: sprite.frame === undefined ? -1 : Math.max(0, Math.min(sprite.frame, frames.length - 1)),
      x: sprite.x,
      y: sprite.y,
      scale: sprite.scale ?? 1
    })
  }
  return { ready: drawn, missing: placeholders }
}

/** The stand-in boxes of sprites with no art. */
function Placeholders({ missing }: { missing: readonly SpriteSpec[] }) {
  return (
    <>
    {missing.map((sprite) => (
      <View key={sprite.key} style={[styles.placeholder, { left: sprite.x - PLACEHOLDER_WIDTH / 2, top: sprite.y - PLACEHOLDER_FEET }]}>
        <Placeholder label={sprite.label} />
        {sprite.bars ? <View style={{ position: 'absolute', top: PLACEHOLDER_FEET + sprite.bars.top, left: (PLACEHOLDER_WIDTH - sprite.bars.width) / 2, width: sprite.bars.width, gap: 1 }}>
          <View style={{ height: 4, backgroundColor: '#182338', padding: 1 }}><View style={{ height: 2, width: `${barFraction(sprite.bars.hp, sprite.bars.maxHp) * 100}%`, backgroundColor: hpColor(barFraction(sprite.bars.hp, sprite.bars.maxHp)) }} /></View>
          {sprite.bars.sp === undefined ? null : <View style={{ height: 4, backgroundColor: '#182338', padding: 1 }}><View style={{ height: 2, width: `${barFraction(sprite.bars.sp, sprite.bars.maxSp ?? 0) * 100}%`, backgroundColor: '#4e9ef6' }} /></View>}
        </View> : null}
      </View>
    ))}
    </>
  )
}

/** A sprite that never moves: a fixed frame, no walk, no hit effect, no bars. */
const isStill = (sprite: SpriteSpec): boolean => sprite.frame !== undefined && !sprite.motion && !sprite.effect && !sprite.bars

/**
 * Draws a scene of sprites in one Skia canvas. A scene whose sprites are all still (every one has a fixed frame, no
 * motion, effect or bars) is drawn once without the clock; any other scene is animated. The two live in separate
 * components so the hooks of each stay in the same order.
 */
export function SpriteCanvas(props: SpriteCanvasProps) {
  if (props.sprites.length === 0 || !props.sprites.every(isStill)) return <AnimatedSpriteCanvas {...props} />
  // On web every Skia canvas is a WebGL context and the browser keeps only about 16 (F7): a list of still sprites
  // is drawn into images there instead. Native canvases are not WebGL contexts and keep their canvas.
  return Platform.OS === 'web' ? <StillSpriteImage {...props} /> : <StillSpriteCanvas {...props} />
}

/** Draws still sprites at their fixed frame: the one draw code for the still canvas and the still image. */
function drawStill(canvas: SkCanvas, ready: readonly ReadySprite[]): void {
  for (const sprite of ready) {
    const ops = sprite.frames[Math.max(0, sprite.frozenFrame)]
    if (ops === undefined) continue
    canvas.save()
    canvas.translate(Math.round(sprite.x), Math.round(sprite.y))
    canvas.scale(sprite.scale, sprite.scale)
    for (const op of ops) {
      canvas.save()
      canvas.translate(op.x, op.y)
      if (op.rotationDeg !== 0) canvas.rotate(op.rotationDeg, 0, 0)
      canvas.scale(op.scaleX, op.scaleY)
      canvas.drawImageRectOptions(op.image, op.src, op.dst, FilterMode.Nearest, MipmapMode.None, op.paint)
      canvas.restore()
    }
    canvas.restore()
  }
}

/** PNG data URIs of still pictures by their key, least recently used first. Strings only: no Skia object is kept. */
const stillImages = new Map<string, string>()
/** How many still pictures are kept (a few KB each); the Map sheet shows a few dozen rows. */
const STILL_IMAGES_MAX = 256

/** Empties the still picture cache (tests). */
export function clearStillSpriteImages(): void {
  stillImages.clear()
}

/** Where a sheet stands for a still picture: none, loading, ready (its image is in the cache) or failed. */
function sheetState(ref: SheetRef | null | undefined): 'none' | 'loading' | 'ready' | 'failed' {
  if (!ref) return 'none'
  if (spriteCache.get(ref) !== null) return 'ready'
  return spriteCache.state(ref) === 'failed' ? 'failed' : 'loading'
}

/**
 * What a still picture depends on: the box, the pixel ratio and, per sprite, its sheets with their load states,
 * action, frame and spot. The states are in the key so a picture drawn without a failed sheet is not shown again
 * once that sheet loads.
 */
function stillKey(width: number, height: number, ratio: number, sprites: readonly SpriteSpec[]): string {
  return JSON.stringify([width, height, ratio, sprites.map((s) => [s.sheet?.image ?? null, s.sheet?.dye ?? null, sheetState(s.sheet), s.head?.image ?? null, s.head?.dye ?? null, sheetState(s.head), s.group, s.facing, s.frame, s.x, s.y, s.scale ?? 1])])
}

/**
 * Draws still sprites once into a CPU raster surface (`Skia.Surface.Make`, no WebGL) and encodes it as a PNG data
 * URI. The surface is sized and scaled by the device pixel ratio exactly as Skia's web canvas sizes its own, so the
 * image shows one of its pixels per screen pixel. Null when the platform cannot make the surface.
 */
function stillImageUri(key: string, width: number, height: number, ratio: number, ready: readonly ReadySprite[]): string | null {
  const known = stillImages.get(key)
  if (known !== undefined) {
    stillImages.delete(key)
    stillImages.set(key, known)
    return known
  }
  // Like the canvas element's own size: a fractional pixel count is cut off.
  const pixelWidth = Math.floor(width * ratio)
  const pixelHeight = Math.floor(height * ratio)
  if (pixelWidth <= 0 || pixelHeight <= 0) return null
  let uri: string | null = null
  try {
    const surface = Skia.Surface.Make(pixelWidth, pixelHeight)
    if (surface === null) return null
    try {
      const canvas = surface.getCanvas()
      canvas.save()
      canvas.scale(ratio, ratio)
      drawStill(canvas, ready)
      canvas.restore()
      surface.flush()
      const image = surface.makeImageSnapshot()
      try {
        uri = `data:image/png;base64,${image.encodeToBase64()}`
      } finally {
        image.dispose()
      }
    } finally {
      surface.dispose()
    }
  } catch {
    return null
  }
  stillImages.set(key, uri)
  if (stillImages.size > STILL_IMAGES_MAX) {
    const oldest = stillImages.keys().next().value
    if (oldest !== undefined) stillImages.delete(oldest)
  }
  return uri
}

/**
 * Web: the picture of still sprites as an RN Image (F7), drawn once per key and cached, so a list of rows opens no
 * WebGL context. Empty until every sheet has loaded, then drawn; it falls back to the canvas when it cannot draw.
 */
function StillSpriteImage(props: SpriteCanvasProps) {
  const { width, height, sprites, children } = props
  const cacheVersion = useSheetImages(sprites.flatMap((sprite) => [sprite.sheet, sprite.head]))
  const { ready, missing } = useMemo(() => readySprites(sprites), [sprites, cacheVersion])
  const ratio = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1
  // Nothing is drawn (or cached) until the body and the head of every sprite are in, or have failed: a picture drawn
  // while the head still loads would lack it.
  const loading = ready.length + missing.length < sprites.length || sprites.some((s) => sheetState(s.sheet) === 'loading' || sheetState(s.head) === 'loading')
  const uri = useMemo(
    () => (loading || ready.length === 0 ? null : stillImageUri(stillKey(width, height, ratio, sprites), width, height, ratio, ready)),
    [loading, ready, width, height, ratio, sprites]
  )
  if (!loading && ready.length > 0 && uri === null) return <StillSpriteCanvas {...props} />
  return (
    <View style={{ width, height }}>
      {uri === null ? null : <Image source={{ uri, width, height }} style={{ width, height }} accessibilityIgnoresInvertColors />}
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <Placeholders missing={missing} />
        {children}
      </View>
    </View>
  )
}

/** The picture of still sprites, recorded once: no clock, no worklet. */
function StillSpriteCanvas({ width, height, sprites, children }: SpriteCanvasProps) {
  const cacheVersion = useSheetImages(sprites.flatMap((sprite) => [sprite.sheet, sprite.head]))
  const wrapper = useSrgbBuffer()
  const { ready, missing } = useMemo(() => readySprites(sprites), [sprites, cacheVersion])
  const picture = useMemo(() => createPicture((canvas) => drawStill(canvas, ready)), [ready])
  return (
    <View ref={wrapper} style={{ width, height }}>
      <Canvas style={{ width, height }}>
        <Picture picture={picture} />
      </Canvas>
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <Placeholders missing={missing} />
        {children}
      </View>
    </View>
  )
}

/**
 * Draws a whole scene of animated sprites in one Skia canvas. All sprites share one clock; on every display frame
 * a worklet picks each sprite's frame from the clock and records the draw calls into one picture, so React does
 * not re-render while things animate. Sprites lower on the screen are drawn over those above them.
 */
function AnimatedSpriteCanvas({ width, height, sprites, children }: SpriteCanvasProps) {
  const cacheVersion = useSheetImages(sprites.flatMap((sprite) => [sprite.sheet, sprite.head]))
  const clock = useClock()
  const wrapper = useSrgbBuffer()
  /** The `spriteNowMs()` time at which `clock` read zero. */
  const [originMs] = useState(spriteNowMs)

  // `cacheVersion` is listed so the lists are rebuilt when a sheet finishes loading.
  const { ready, missing } = useMemo(() => readySprites(sprites), [sprites, cacheVersion])

  const picture = useDerivedValue(() => {
    'worklet'
    const nowMs = originMs + clock.value
    return createPicture((canvas) => {
      for (let at = 0; at < ready.length; at++) {
        const sprite = ready[at]!
        const motion = sprite.motion
        const walking = motion !== null && nowMs < motion.untilMs && (nowMs < motion.attackAtMs || nowMs >= motion.returnAtMs)
        const frames = walking ? (nowMs < motion!.attackAtMs ? sprite.walkFrames : sprite.returnFrames) : sprite.frames
        const start = motion && !walking ? motion.attackAtMs : sprite.startedAtMs
        const index =
          sprite.frozenFrame >= 0
            ? sprite.frozenFrame
            : frameIndexOf(frames.length, walking ? sprite.walkDelayMs : sprite.delayMs, nowMs - start, walking ? 'loop' : sprite.mode, walking ? null : sprite.durationMs)
        const ops = frames[index]
        if (ops === undefined) continue
        canvas.save()
        const effect = sprite.effect
        const knock = effect ? knockbackAt(effect.hitAtMs, nowMs, effect.heavy) * effect.direction : 0
        const x = (motion ? coordinateAt(sprite.x, motion.fromX, motion.targetX, motion, nowMs) : sprite.x) + knock
        const y = motion ? coordinateAt(sprite.y, motion.fromY, motion.targetY, motion, nowMs) : sprite.y
        canvas.translate(Math.round(x), Math.round(y))
        if (effect && nowMs < effect.castUntilMs) {
          canvas.drawOval(castOuter, castPaint)
          canvas.drawOval(castInner, castPaint)
        }
        canvas.scale(sprite.scale, sprite.scale)
        for (const op of ops) {
          canvas.save()
          canvas.translate(op.x, op.y)
          if (op.rotationDeg !== 0) canvas.rotate(op.rotationDeg, 0, 0)
          canvas.scale(op.scaleX, op.scaleY)
          canvas.drawImageRectOptions(op.image, op.src, op.dst, FilterMode.Nearest, MipmapMode.None,
            effect && nowMs >= effect.hitAtMs && nowMs < effect.hitAtMs + 110 ? op.flashPaint : op.paint)
          canvas.restore()
        }
        canvas.restore()
      }
      // Draw bars last so a neighbour's sprite cannot cover them. Rectangles/paints are built on events only.
      for (let at = 0; at < ready.length; at++) {
        const sprite = ready[at]!
        if (sprite.bars.length === 0) continue
        const motion = sprite.motion
        const effect = sprite.effect
        const knock = effect ? knockbackAt(effect.hitAtMs, nowMs, effect.heavy) * effect.direction : 0
        const x = (motion ? coordinateAt(sprite.x, motion.fromX, motion.targetX, motion, nowMs) : sprite.x) + knock
        const y = motion ? coordinateAt(sprite.y, motion.fromY, motion.targetY, motion, nowMs) : sprite.y
        canvas.save()
        canvas.translate(Math.round(x), Math.round(y))
        for (let barAt = 0; barAt < sprite.bars.length; barAt++) {
          const bar = sprite.bars[barAt]!
          canvas.drawRect(bar.track, barTrackPaint)
          canvas.drawRect(bar.fill, bar.paint)
        }
        canvas.restore()
      }
    })
  }, [ready, originMs])

  return (
    <View ref={wrapper} style={{ width, height }}>
      <Canvas style={{ width, height }}>
        <Picture picture={picture} />
      </Canvas>
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <Placeholders missing={missing} />
        {children}
      </View>
    </View>
  )
}

/** The placeholder is centred on the sprite's spot, with its box standing where the feet would be. */
const PLACEHOLDER_WIDTH = 96
const PLACEHOLDER_FEET = 56

const styles = StyleSheet.create({
  placeholder: { position: 'absolute', width: PLACEHOLDER_WIDTH, alignItems: 'center' }
})
