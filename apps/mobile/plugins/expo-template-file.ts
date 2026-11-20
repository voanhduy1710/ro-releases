import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { gunzipSync } from 'node:zlib'

const BLOCK = 512

/**
 * Reads one file out of the Android project template that ships inside the installed `expo` package
 * (`template.tgz`), so tests run against the template the next prebuild will really use.
 */
export function expoTemplateFile(pathInTemplate: string): string {
  const require = createRequire(import.meta.url)
  const tar = gunzipSync(readFileSync(require.resolve('expo/template.tgz')))
  let offset = 0
  while (offset + BLOCK <= tar.length) {
    const name = textField(tar, offset, 100)
    if (name === '') break
    const size = parseInt(textField(tar, offset + 124, 12), 8)
    const prefix = textField(tar, offset + 345, 155)
    const fullName = prefix === '' ? name : `${prefix}/${name}`
    if (fullName === pathInTemplate) {
      return tar.subarray(offset + BLOCK, offset + BLOCK + size).toString('utf8')
    }
    offset += BLOCK + Math.ceil(size / BLOCK) * BLOCK
  }
  throw new Error(`expo/template.tgz has no file ${pathInTemplate}`)
}

/** A tar header field: text padded with zero bytes. */
function textField(tar: Buffer, start: number, length: number): string {
  const field = tar.subarray(start, start + length)
  const end = field.indexOf(0)
  return field
    .subarray(0, end === -1 ? length : end)
    .toString('utf8')
    .trim()
}
