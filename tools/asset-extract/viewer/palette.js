'use strict';
// Classic script so the offline file-picker viewer also works when opened directly from disk.
globalThis.SpritePalettes = Object.freeze({
  apply(base, mask, palette) {
    if (base.length !== mask.length || base.length % 4 !== 0) throw new Error('Index mask dimensions do not match the sprite')
    if (palette.length !== 1024) throw new Error('Palette must contain exactly 1024 bytes')
    const result = new Uint8ClampedArray(base)
    for (let pixel = 0; pixel < base.length; pixel += 4) {
      if (mask[pixel + 3] === 0) continue // Preserve true-color pixels and atlas padding.
      const index = mask[pixel]
      result[pixel] = index === 0 ? 0 : palette[index*4]
      result[pixel+1] = index === 0 ? 0 : palette[index*4+1]
      result[pixel+2] = index === 0 ? 0 : palette[index*4+2]
      result[pixel+3] = index === 0 ? 0 : 255
    }
    return result
  },
  file(name) {
    const match = /^(body|head)_([\w]+_[mf])_(\d+)\.pal$/i.exec(name)
    if (!match || !Number.isSafeInteger(Number(match[3]))) return null
    const head = /^head_[1-9]\d*_[mf]$/.test(match[2])
    if ((match[1] === 'head') !== head) return null
    return {kind:match[1],target:match[2],color:Number(match[3])}
  }
})
