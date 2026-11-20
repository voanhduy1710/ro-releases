import { ImportError, type Reference } from './reference.ts'

/**
 * One top-level definition of an NPC script file. rAthena writes them as four tab-separated words:
 * `<position> TAB <type> TAB <name> TAB <parameters>`, for example
 * `prontera,107,215,0  warp  prt01  2,2,prt_in,240,139`.
 */
export type NpcEntry = {
  file: string
  line: number
  /** `map,x,y,facing`, or `-` for an NPC that is nowhere, or `function`. */
  position: string
  /** `warp`, `monster`, `shop`, `script`, `duplicate` and so on, lower case. */
  type: string
  /** The state in `warp(DISABLED)` / `script(HIDDEN)`, or the source in `duplicate(Source)`; otherwise empty. */
  option: string
  name: string
  parameters: string
  /** Code between the braces, for script NPCs and functions; otherwise empty. */
  body: string
}

/** Where the Pre-Renewal server starts reading its list of NPC script files. */
const MAIN_CONF = 'npc/pre-re/scripts_main.conf'

/**
 * Script files the Pre-Renewal server loads, in order: follows `import:` lines from the main list, collects `npc:`
 * lines, and honours `delnpc:`. Lines that are commented out are not read, exactly as on the server.
 */
export function listNpcFiles(ref: Reference): string[] {
  const files: string[] = []
  const seen = new Set<string>()
  const read = (conf: string, from: string | null): void => {
    if (seen.has(conf)) return
    seen.add(conf)
    if (!ref.exists(conf)) throw new ImportError(from ?? conf, null, `script list ${conf} does not exist`)
    ref
      .readText(conf)
      .split(/\r?\n/)
      .forEach((raw, index) => {
        const text = raw.replace(/\/\/.*$/, '').trim()
        if (text === '') return
        const match = /^(npc|import|delnpc)\s*:\s*(.+)$/.exec(text)
        if (match === null) throw new ImportError(conf, index + 1, `cannot read "${text}"`)
        const [, key, path = ''] = match
        if (key === 'import') read(path, conf)
        else if (key === 'npc') files.push(path)
        else if (files.includes(path)) files.splice(files.indexOf(path), 1)
      })
  }
  read(MAIN_CONF, null)
  return [...new Set(files)]
}

/** Reads the top-level definitions of one NPC script file. */
export function readNpcFile(ref: Reference, file: string): NpcEntry[] {
  if (!ref.exists(file)) throw new ImportError(file, null, 'script file does not exist')
  const text = stripComments(ref.readText(file))
  const entries: NpcEntry[] = []
  let line = 1
  let pos = 0
  while (pos < text.length) {
    const lineStart = pos
    const entryLine = line
    const newline = text.indexOf('\n', lineStart)
    const lineEnd = newline === -1 ? text.length : newline
    pos = lineEnd + 1
    line++

    const words = text.slice(lineStart, lineEnd).replace(/\r$/, '').split('\t')
    const [position = '', rawType = '', name = ''] = words
    const typeMatch = /^([a-z0-9_]+)(?:\((.*)\))?$/i.exec(rawType.trim())
    if (words.length < 3 || position.trim() === '' || typeMatch === null) continue

    const type = (typeMatch[1] ?? '').toLowerCase()
    let parameters = words.slice(3).join('\t')
    let body = ''
    const brace = parameters.indexOf('{')
    if (brace !== -1 && type === 'script') {
      // The code runs from this brace to its partner, usually many lines further down.
      const parametersStart = lineStart + position.length + rawType.length + name.length + 3
      const bodyStart = parametersStart + brace + 1
      const bodyEnd = matchingBrace(text, bodyStart)
      if (bodyEnd === -1) throw new ImportError(file, entryLine, `script "${name}" has no closing brace`)
      body = text.slice(bodyStart, bodyEnd)
      parameters = parameters.slice(0, brace).replace(/,\s*$/, '')
      const next = text.indexOf('\n', bodyEnd)
      pos = next === -1 ? text.length : next + 1
      line = entryLine + countLines(text, lineStart, pos)
    }
    entries.push({
      file,
      line: entryLine,
      position: position.trim(),
      type,
      option: typeMatch[2] ?? '',
      name: name.trim(),
      parameters: parameters.trim(),
      body
    })
  }
  return entries
}

function countLines(text: string, from: number, to: number): number {
  let count = 0
  for (let i = from; i < to; i++) if (text.charCodeAt(i) === 10) count++
  return count
}

/** Removes `//` and block comments, keeping every line break so line numbers stay right. Strings are left alone. */
function stripComments(text: string): string {
  let out = ''
  let i = 0
  while (i < text.length) {
    const ch = text.charAt(i)
    if (ch === '"') {
      const end = stringEnd(text, i)
      out += text.slice(i, end)
      i = end
    } else if (ch === '/' && text[i + 1] === '/') {
      while (i < text.length && text[i] !== '\n') i++
    } else if (ch === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2)
      const stop = end === -1 ? text.length : end + 2
      out += text.slice(i, stop).replace(/[^\n]/g, '')
      i = stop
    } else {
      out += ch
      i++
    }
  }
  return out
}

/** Index just past the string that opens at `start`. A string never runs past the end of its line. */
function stringEnd(text: string, start: number): number {
  let i = start + 1
  while (i < text.length && text[i] !== '"' && text[i] !== '\n') {
    if (text[i] === '\\') i++
    i++
  }
  return Math.min(text.length, text[i] === '"' ? i + 1 : i)
}

/** Index of the brace closing the block whose content starts at `start`; -1 when it never closes. */
function matchingBrace(text: string, start: number): number {
  let depth = 1
  let i = start
  while (i < text.length) {
    const ch = text[i]
    if (ch === '"') {
      i = stringEnd(text, i)
      continue
    }
    if (ch === '{') depth++
    else if (ch === '}' && --depth === 0) return i
    i++
  }
  return -1
}

/** Parsed `map,x,y[,...]` position; null for `-` and `function`. */
export function parsePosition(entry: NpcEntry): { map: string; x: number; y: number; rest: number[] } | null {
  const parts = entry.position.split(',').map((p) => p.trim())
  if (parts.length < 3) return null
  const [map = '', ...numbers] = parts
  const values = numbers.map(Number)
  if (values.some((v) => !Number.isFinite(v))) {
    throw new ImportError(entry.file, entry.line, `position "${entry.position}" is not map,x,y`)
  }
  return { map: mapName(map), x: values[0] ?? 0, y: values[1] ?? 0, rest: values.slice(2) }
}

/** Map names carry the client's file extension in some scripts. */
export function mapName(raw: string): string {
  return raw.trim().replace(/\.gat$/i, '')
}

/** Every definition of every script file the Pre-Renewal server loads. */
export function readAllNpcEntries(ref: Reference): NpcEntry[] {
  return listNpcFiles(ref).flatMap((file) => readNpcFile(ref, file))
}

/** The name the server identifies an NPC by: the part after `::` when present. */
export function uniqueName(name: string): string {
  const parts = name.split('::')
  return (parts[1] ?? parts[0] ?? '').trim()
}

/** The name players see: before `::`, without the hidden `#suffix`. */
export function displayName(name: string): string {
  return ((name.split('::')[0] ?? '').split('#')[0] ?? '').trim()
}
