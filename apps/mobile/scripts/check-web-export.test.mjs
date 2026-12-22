import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { checkWebExport } from './check-web-export.mjs'

const dirs = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})
const md5 = (text) => createHash('md5').update(text).digest('hex')
const icon = `assets/icon.${md5('icon bytes')}.png`
const back = `assets/back.${md5('all sizes')}`
const png = Buffer.from('....0000IEND.B`.', 'latin1')
png.set([0, 0, 0, 0], 4)
png.set([0xae, 0x42, 0x60, 0x82], 12)
const chunk = '_expo/static/js/web/fight-0123.js'

/** A small, complete export; `put` replaces one of its files, `drop` removes one. */
function exported() {
  const dist = mkdtempSync(path.join(tmpdir(), 'web-export-'))
  dirs.push(dist)
  const put = (file, contents) => {
    mkdirSync(path.dirname(path.join(dist, file)), { recursive: true })
    writeFileSync(path.join(dist, file), contents)
  }
  put('index.html', '<html><script src="/main.js" defer></script></html>\n')
  put('canvaskit.wasm', Buffer.from([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0]))
  put('metadata.json', '{"version":0}')
  put('favicon.ico', 'icon')
  put('main.js', `const art={uri:"/${icon}"},back="/${back}.png",screens=["/${chunk}"];`)
  put(chunk, 'const fight=1;')
  put(icon, 'icon bytes')
  // One picture in several sizes shares one hash, which cannot be worked out again from these files.
  for (const size of ['', '@2x', '@4x']) put(`${back}${size}.png`, png)
  return { dist, put, drop: (file) => rmSync(path.join(dist, file)) }
}
const native = (file) => path.normalize(file)

describe('checkWebExport', () => {
  it('passes a complete export', () => {
    expect(checkWebExport(exported().dist)).toEqual([])
  })

  it.each([icon, `${back}@2x.png`, chunk, 'index.html', 'canvaskit.wasm', 'metadata.json', 'favicon.ico'])('refuses an empty %s', (file) => {
    const { dist, put } = exported()
    put(file, '')
    expect(checkWebExport(dist)).toContain(`${native(file)} is empty`)
  })

  it.each([
    [icon, 'icon by'],
    [`${back}@2x.png`, png.subarray(0, 13)],
    [chunk, 'const fight='],
    ['index.html', '<html><script src="/main.js" def'],
    ['canvaskit.wasm', Buffer.from([0, 0x61, 0x73, 0x6d, 1, 0])],
    ['metadata.json', '{"vers']
  ])('refuses a half-written %s', (file, contents) => {
    const { dist, put } = exported()
    put(file, contents)
    expect(checkWebExport(dist).join('\n')).toContain(`${native(file)} is damaged`)
  })

  it.each([icon, `${back}.png`, chunk])('refuses an export without %s, which the game loads', (file) => {
    const { dist, drop } = exported()
    drop(file)
    expect(checkWebExport(dist)).toContain(`main.js loads /${file}, which is not in dist`)
  })
})
