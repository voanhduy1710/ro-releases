import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { PNG } from 'pngjs'
import { coverage, type Gap, type SectionResult } from './manifest.ts'
import { decodeBmp } from './sprite/bmp.ts'
import { uiWanted, type UiTile } from './ui-list.ts'
import { wantedSkills } from './wanted.ts'
import type { ExtractContext } from './write-sprite.ts'

// The folder is Korean ("user interface"); written as escapes so no tool mangles the file.
const UI_FOLDER = 'data\\texture\\유저인터페이스\\'

interface UiPiece {
  file: string
  width: number
  height: number
  group: string
  role: string
  tile: UiTile
}

interface SkillIcon {
  file: string
  width: number
  height: number
}

/** What the manifest says to anyone building a window from the pieces. Written next to the list of pieces. */
const NOTES = {
  fonts:
    'The client draws text with a system font (Gulim, or Arial, at 12 px) and ships no font file, so no font is ' +
    "extracted. The mockups and the app use the phone's own sans-serif at 12 to 14 px instead.",
  frames:
    'A window frame is nine pieces: sysbox_lu / mu / ru (top row), lm / bg / rm (middle row), ld / md / rd (bottom ' +
    'row), each 14 × 14. Corners are drawn once, edges stretch along their side, bg fills the inside. Title bars are ' +
    'titlebar_left + titlebar_mid (stretches) + titlebar_right; buttons are btn_<state>_left + _mid (stretches) + ' +
    '_right with state out, over, press or disable; gauges are gze_bg_left / mid / right for the track and ' +
    'gzeblue / gzered _left / mid / right for the fill.',
  colours:
    "Transparent pixels are the client's magenta (FF00FF). The client has no green HP gauge picture; it paints " +
    'the HP bar green and the SP bar blue itself, so those colours are not in the art.',
  korean:
    'Pieces with "korean-label" in the role carry Korean text in the picture; use the three-part buttons with your ' +
    'own text instead.',
  skillIcons:
    'skillIcons/<AegisName>.png are the 24 × 24 skill pictures (the client keeps them next to the item icons, named ' +
    'by the lower-case internal name), for every skill that sits in some job tree.'
}

/** Decodes one client bitmap and writes it as PNG under `<out>/<file>`; returns its size. */
function writePng(context: ExtractContext, clientPath: string, file: string): { width: number; height: number } {
  const bitmap = decodeBmp(context.grf.read(clientPath))
  const image = new PNG({ width: bitmap.width, height: bitmap.height })
  bitmap.rgba.copy(image.data)
  const target = join(context.outDir, file)
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(target, PNG.sync.write(image))
  return { width: bitmap.width, height: bitmap.height }
}

/**
 * Writes `ui/<name>.png` (transparent window art) for every piece in `ui-list.ts` and `ui/skills/<AegisName>.png`
 * for every skill in a job tree, and describes them (size, group, how a piece tiles) in the manifest's `ui` section.
 */
export function extractUi(context: ExtractContext): SectionResult {
  const started = Date.now()
  const pieces: Record<string, UiPiece> = {}
  const skillIcons: Record<string, SkillIcon> = {}
  const gaps: Gap[] = []

  const extract = (name: string, clientPath: string, file: string): { width: number; height: number } | undefined => {
    if (!context.grf.has(clientPath)) {
      gaps.push({ name, reason: `${clientPath} is not in the client` })
      return undefined
    }
    try {
      return writePng(context, clientPath, file)
    } catch (error) {
      gaps.push({ name, reason: `could not be decoded: ${(error as Error).message}` })
      return undefined
    }
  }

  for (const wanted of uiWanted) {
    const folder = wanted.folder === '' ? '' : `${wanted.folder}\\`
    const file = `ui/${wanted.name}.png`
    const size = extract(wanted.name, `${UI_FOLDER}${folder}${wanted.file}.bmp`, file)
    if (size) pieces[wanted.name] = { file, ...size, group: wanted.group, role: wanted.role, tile: wanted.tile }
  }

  const skills = wantedSkills()
  for (const skill of skills) {
    const file = `ui/skills/${skill.aegisName}.png`
    const size = extract(skill.aegisName, `${UI_FOLDER}item\\${skill.aegisName.toLowerCase()}.bmp`, file)
    if (size) skillIcons[skill.aegisName] = { file, ...size }
  }

  const wanted = uiWanted.length + skills.length
  const found = Object.keys(pieces).length + Object.keys(skillIcons).length
  return {
    manifest: { notes: NOTES, pieces, skillIcons },
    report: {
      wantedFrom: `ui-list.ts and ${skills.length} skills of packages/game-data/data/skill-trees.json`,
      wanted,
      found,
      coverage: coverage(found, wanted),
      seconds: (Date.now() - started) / 1000,
      gaps,
      warnings: [],
      versions: {}
    }
  }
}
