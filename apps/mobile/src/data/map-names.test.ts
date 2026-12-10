import { describe, expect, it, vi } from 'vitest'

vi.mock('./asset-index.ts', () => ({ assetIndex: { mapDisplayName: (map: string) => (map === 'new_1-3' ? 'Training Ground 1' : map) } }))
const { mapDisplayName, mapPlaceName } = await import('./map-names.ts')

describe('map names', () => {
  it('mapPlaceName is the name without the code', () => {
    expect(mapPlaceName('new_1-3')).toBe('Training Ground 1')
    expect(mapPlaceName('new_1-3')).not.toContain('(')
  })
  it('mapPlaceName falls back to the code when no name exists', () => {
    expect(mapPlaceName('no_such_map')).toBe('no_such_map')
  })
  it('mapDisplayName keeps name (code) for the map detail', () => {
    expect(mapDisplayName('new_1-3')).toBe('Training Ground 1 (new_1-3)')
    expect(mapDisplayName('no_such_map')).toBe('no_such_map')
  })
})
