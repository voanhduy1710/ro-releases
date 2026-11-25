import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import iconv from 'iconv-lite'
import type { GrfSet } from './grf/grf-set.ts'
import { coverage, type Gap, type SectionResult } from './manifest.ts'
import { wantedSkills } from './wanted.ts'

/**
 * The client's text tables the app shows (stage 5 Task 13): `tables/skill-descriptions.json`, the English skill
 * descriptions of the client's `skilldescript` table, by internal skill name. Written to `assets-out/` (git-ignored)
 * like the art; nothing from the client is committed.
 *
 * The English text is a plain Lua source in Trinity.grf; kRO's own archives hold a compiled, Korean one, which is
 * passed over. The first readable file in this order wins.
 */
const DESCRIPTION_FILES = [
  'data\\lua files\\skillinfoz\\skilldescript.lua',
  'data\\luafiles514\\lua files\\skillinfoz\\skilldescript.lub',
  'data\\lua files\\skillinfoz\\skilldescript.lub'
]

/** One skill's description: the client's lines, colour codes taken out, without the name and "Max Level" lines. */
export type SkillDescriptions = Record<string, string[]>

export function extractTables(grf: GrfSet, outDir: string): SectionResult {
  const started = Date.now()
  const warnings: string[] = []
  let parsed: SkillDescriptions | null = null
  let source: string | null = null
  for (const name of DESCRIPTION_FILES) {
    if (!grf.has(name)) continue
    const file = grf.read(name)
    if (file[0] === 0x1b) {
      warnings.push(`${name} (${grf.source(name)?.path}) is compiled Lua; passed over`)
      continue
    }
    parsed = parseSkillDescriptions(iconv.decode(file, 'win1252'))
    source = name
    break
  }

  const wanted = wantedSkills()
  const descriptions: SkillDescriptions = {}
  const gaps: Gap[] = []
  for (const skill of wanted) {
    const lines = parsed?.[skill.aegisName]
    if (lines !== undefined && lines.length > 0) descriptions[skill.aegisName] = lines
    else gaps.push({ name: skill.aegisName, ...(skill.id === undefined ? {} : { id: skill.id }), reason: parsed === null ? 'no readable skilldescript table' : 'not in the client table' })
  }
  const file = 'tables/skill-descriptions.json'
  mkdirSync(join(outDir, 'tables'), { recursive: true })
  writeFileSync(join(outDir, file), `${JSON.stringify(descriptions)}\n`)
  const found = Object.keys(descriptions).length
  return {
    manifest: { skillDescriptions: { file, source, count: found } },
    report: {
      wantedFrom: `${wanted.length} skills of packages/game-data/data/skill-trees.json`,
      wanted: wanted.length,
      found,
      coverage: coverage(found, wanted.length),
      seconds: (Date.now() - started) / 1000,
      gaps,
      warnings,
      versions: {}
    }
  }
}

/**
 * Reads `SKILL_DESCRIPT = { [SKID.NAME] = { "line", ... }, ... }` from Lua source text. Only string entries are
 * kept; `^rrggbb` colour codes are removed; the first line (the name) and a "Max Level" / "MAX Lv" line are
 * dropped, since the screen shows both already. Lines left empty are dropped.
 */
export function parseSkillDescriptions(text: string): SkillDescriptions {
  const out: SkillDescriptions = {}
  const entry = /^\[\s*SKID\.(\w+)\s*\]\s*=\s*\{/
  let name: string | null = null
  let lines: string[] = []
  let at = 0
  while (at < text.length) {
    const ch = text[at]!
    if (ch === '-' && text[at + 1] === '-') {
      at = afterComment(text, at)
    } else if (ch === '"' || ch === "'") {
      const [value, end] = readString(text, at)
      if (name !== null) lines.push(value)
      at = end
    } else if (ch === '[' && name === null) {
      const match = entry.exec(text.slice(at, at + 200))
      if (match !== null) {
        name = match[1]!
        lines = []
        at += match[0].length
      } else at++
    } else if (ch === '}' && name !== null) {
      const cleaned = lines.map((line) => line.replace(/\^[0-9a-fA-F]{6}/g, '').replace(/\s+/g, ' ').trim())
      out[name] = cleaned.slice(1).filter((line) => line !== '' && !/^max(imum)?\s*(level|lv)\b/i.test(line))
      name = null
      at++
    } else at++
  }
  return out
}

/** The index after a Lua comment starting at `start` (`--` to the line end, or a `--[[ ]]` / `--[==[ ]==]` block). */
function afterComment(text: string, start: number): number {
  const block = /^--\[(=*)\[/.exec(text.slice(start, start + 16))
  if (block !== null) {
    const close = text.indexOf(`]${block[1]}]`, start + block[0].length)
    return close < 0 ? text.length : close + block[1]!.length + 2
  }
  const newline = text.indexOf('\n', start)
  return newline < 0 ? text.length : newline + 1
}

/** A Lua quoted string starting at `start`: its value and the index after the closing quote. */
function readString(text: string, start: number): [string, number] {
  const quote = text[start]
  let value = ''
  let at = start + 1
  while (at < text.length && text[at] !== quote) {
    if (text[at] === '\\' && at + 1 < text.length) {
      const next = text[at + 1]!
      const digits = /^\d{1,3}/.exec(text.slice(at + 1, at + 4))
      if (digits !== null) {
        value += String.fromCharCode(Number(digits[0]))
        at += 1 + digits[0].length
        continue
      }
      value += next === 'n' ? '\n' : next === 't' ? '\t' : next === 'r' ? '\r' : next
      at += 2
    } else value += text[at++]
  }
  return [value, at + 1]
}
