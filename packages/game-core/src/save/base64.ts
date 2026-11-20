/**
 * Base64 (the standard alphabet, with `=` padding) written out by hand. The phone's JavaScript engine has no
 * `Buffer`, and its `btoa` / `atob` cannot be counted on, so the save uses nothing but arithmetic on byte values.
 */

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
const PAD = 61 // '='

/** Character code of the letter for each 6-bit value. */
const LETTER = Uint8Array.from(ALPHABET, (letter) => letter.charCodeAt(0))

/** The 6-bit value of each character code below 128; -1 for characters outside the alphabet. */
const VALUE = new Int8Array(128).fill(-1)
LETTER.forEach((code, value) => {
  VALUE[code] = value
})

/** Characters handed to `String.fromCharCode` in one call; small enough for every engine's argument limit. */
const CHUNK = 8_192

export function encodeBase64(bytes: Uint8Array): string {
  const codes = new Uint8Array(Math.ceil(bytes.length / 3) * 4)
  let out = 0
  for (let at = 0; at < bytes.length; at += 3) {
    const left = bytes.length - at
    const group = ((bytes[at] as number) << 16) | ((left > 1 ? (bytes[at + 1] as number) : 0) << 8) | (left > 2 ? (bytes[at + 2] as number) : 0)
    codes[out++] = LETTER[group >> 18] as number
    codes[out++] = LETTER[(group >> 12) & 63] as number
    codes[out++] = left > 1 ? (LETTER[(group >> 6) & 63] as number) : PAD
    codes[out++] = left > 2 ? (LETTER[group & 63] as number) : PAD
  }
  let text = ''
  for (let at = 0; at < codes.length; at += CHUNK) {
    text += String.fromCharCode.apply(null, codes.subarray(at, at + CHUNK) as unknown as number[])
  }
  return text
}

/** The bytes, or a sentence saying why the text is not base64. White space must already be removed. */
export function decodeBase64(text: string): Uint8Array | string {
  let length = text.length
  for (let pads = 0; pads < 2 && length > 0 && text.charCodeAt(length - 1) === PAD; pads++) length--

  const bytes = new Uint8Array(Math.floor((length * 3) / 4))
  let out = 0
  let bits = 0
  let held = 0
  for (let at = 0; at < length; at++) {
    const code = text.charCodeAt(at)
    const value = code < 128 ? (VALUE[code] as number) : -1
    if (value < 0) return `character ${at + 1} is not a base64 character`
    held = ((held << 6) | value) & 0xffff
    bits += 6
    if (bits >= 8) {
      bits -= 8
      bytes[out++] = (held >> bits) & 0xff
    }
  }
  if (text.length % 4 !== 0) return 'the length is not a multiple of 4: the text looks cut short'
  return bytes
}
