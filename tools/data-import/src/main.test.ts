import { existsSync, mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { GameDataFile } from '@ro-idle/game-data'
import { loadDataFile, loadItems, loadMeta, loadMobs } from '@ro-idle/game-data/node'
import { main } from './main.ts'
import { ImportError } from './reference.ts'
import { fixtureReference } from './test-fixture.ts'
import { readTxtFile } from './txt-db.ts'
import { loadYamlDb } from './yaml-db.ts'

const DATA_FILES: GameDataFile[] = [
  'mobs.json',
  'mob-skills.json',
  'items.json',
  'item-combos.json',
  'refine.json',
  'item-groups.json',
  'arrow-crafting.json',
  'maps.json',
  'warps.json',
  'spawns.json',
  'shops.json',
  'jobs.json',
  'exp.json',
  'statpoints.json',
  'skills.json',
  'skill-trees.json',
  'element-table.json',
  'size-table.json',
  'pets.json',
  'homunculus.json',
  'mercenaries.json',
  'statuses.json'
]

function capture(): { lines: string[]; errors: string[]; log(line: string): void; error(line: string): void } {
  const lines: string[] = []
  const errors: string[] = []
  return { lines, errors, log: (line) => lines.push(line), error: (line) => errors.push(line) }
}

const header = (type: string): string => `Header:\n  Type: ${type}\n  Version: 1\n`

describe('a reference file that fails to parse (Review Focus 1)', () => {
  const brokenItems = [
    'Header:',
    '  Type: ITEM_DB',
    '  Version: 3',
    'Body:',
    '  - Id: 501',
    '    AegisName: Red_Potion',
    '    Name: [unclosed',
    '  - Id: 502',
    ''
  ].join('\n')

  it('names the file and line, exits non-zero and writes no data files', () => {
    const reference = fixtureReference({ 'db/status.yml': header('STATUS_DB'), 'db/item_db.yml': brokenItems })
    const outDir = join(mkdtempSync(join(tmpdir(), 'ro-idle-out-')), 'data')
    const out = capture()

    const exitCode = main(['--reference', reference.root, '--out', outDir], out)

    expect(exitCode).toBe(1)
    expect(out.errors.join('\n')).toMatch(/db\/item_db\.yml:\d+: YAML error/)
    expect(out.errors.join('\n')).toContain('nothing was written')
    expect(existsSync(outDir)).toBe(false)
  })

  it('reports the line of a YAML error', () => {
    const reference = fixtureReference({ 'db/item_db.yml': brokenItems })
    let caught: unknown
    try {
      loadYamlDb(reference, 'db/item_db.yml')
    } catch (error) {
      caught = error
    }
    expect(caught).toBeInstanceOf(ImportError)
    expect((caught as ImportError).file).toBe('db/item_db.yml')
    expect((caught as ImportError).line).toBeGreaterThanOrEqual(7)
    expect((caught as ImportError).line).toBeLessThanOrEqual(8)
  })

  it('rejects a text database row with the wrong number of columns, with file and line', () => {
    const reference = fixtureReference({ 'db/pre-re/mob_skill_db.txt': '// comment\n1001,a,b\n\n1002,only,three,columns,here\n' })
    expect(() => readTxtFile(reference, 'db/pre-re/mob_skill_db.txt', 3, 3)).toThrowError(
      'db/pre-re/mob_skill_db.txt:4: expected 3 columns, found 5'
    )
  })

  it('follows imports, skips Renewal ones and refuses a missing import', () => {
    const reference = fixtureReference({
      'db/mob_db.yml': `${header('MOB_DB')}Body:\n  - Id: 1\nFooter:\n  Imports:\n  - Path: db/pre-re/mob_db.yml\n    Mode: Prerenewal\n  - Path: db/re/mob_db.yml\n    Mode: Renewal\n  - Path: db/import/mob_db.yml\n`,
      'db/pre-re/mob_db.yml': `${header('MOB_DB')}Body:\n  - Id: 2\n`,
      'db/import-tmpl/mob_db.yml': `${header('MOB_DB')}Body:\n  - Id: 3\n`,
      'db/skill_db.yml': `${header('SKILL_DB')}Footer:\n  Imports:\n  - Path: db/pre-re/skill_db.yml\n`
    })
    const db = loadYamlDb(reference, 'db/mob_db.yml')
    expect(db.rows.map((r) => r.Id)).toEqual([1, 2, 3])
    expect(db.files).toEqual(['db/mob_db.yml', 'db/pre-re/mob_db.yml', 'db/import-tmpl/mob_db.yml'])
    expect(() => loadYamlDb(reference, 'db/skill_db.yml')).toThrowError(/db\/pre-re\/skill_db\.yml: imported file does not exist/)
  })
})

describe('a full import of the real reference', () => {
  it('writes every data file, the report and the meta file, and the loaders read them back', () => {
    const outDir = mkdtempSync(join(tmpdir(), 'ro-idle-out-'))
    const out = capture()

    expect(main(['--out', outDir], out)).toBe(0)

    expect(readdirSync(outDir).sort()).toEqual([...DATA_FILES, 'import-report.json', 'meta.json'].sort())
    // 1004 monsters and 6169 items in the reference, less the 65 monsters and 361 items without client art (art-exclusions.ts).
    expect(loadMobs(outDir)).toHaveLength(939)
    expect(loadItems(outDir)).toHaveLength(5808)
    for (const file of DATA_FILES) expect(loadDataFile(file, outDir), file).toBeTruthy()

    const meta = loadMeta(outDir)
    expect(meta.referenceCommit).toMatch(/^[0-9a-f]{40}$/)
    expect(meta.counts['mobs.json']).toBe(939)
    expect(Number.isNaN(Date.parse(meta.importedAt))).toBe(false)

    // The summary fits one screen and states the coverage.
    expect(out.lines.length).toBeLessThan(50)
    expect(out.lines.join('\n')).toMatch(/Item scripts: \d+ of \d+ scripted items fully translated/)
  }, 120_000)
})
