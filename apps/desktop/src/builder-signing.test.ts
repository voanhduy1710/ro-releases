import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'

const require = createRequire(import.meta.url)
const { signing } = require('../electron-builder.config.cjs') as { signing: (env: Record<string, string | undefined>) => object }

describe('update signature check (review M2)', () => {
  it('a signed build names its publisher, so electron-updater checks the installer signature', () => {
    expect(signing({ CSC_LINK: 'secrets/code-signing.pfx', ROIDLE_WIN_PUBLISHER: 'Example Publisher' })).toEqual({
      signtoolOptions: { publisherName: ['Example Publisher'] }
    })
  })

  it('an unsigned build leaves it out (it could never update otherwise)', () => {
    expect(signing({})).toEqual({})
    expect(signing({ CSC_LINK: 'x.pfx' })).toEqual({})
    expect(signing({ ROIDLE_WIN_PUBLISHER: 'Example Publisher' })).toEqual({})
  })
})
