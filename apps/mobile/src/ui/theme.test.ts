import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { allLooks, colors, defaultLookSettings, motion, radius, resolveLook, spacing, textSizes } from './theme.ts'

describe('look setting', () => {
  it('defaults to faithful windows for the fight and flat panels for lists', () => {
    expect(resolveLook(defaultLookSettings, 'fight')).toBe('a')
    expect(resolveLook(defaultLookSettings, 'lists')).toBe('b')
  })

  it('flips both surfaces with one setting', () => {
    expect(resolveLook(allLooks('a'), 'lists')).toBe('a')
    expect(resolveLook(allLooks('b'), 'fight')).toBe('b')
  })
})

describe('design tokens', () => {
  it('keeps every text size at 12 or above', () => {
    for (const [kind, size] of Object.entries(textSizes)) {
      expect(size.fontSize, kind).toBeGreaterThanOrEqual(12)
    }
  })

  it('sizes title 16/22 bold and display 20/26 bold', () => {
    expect(textSizes.title).toEqual({ fontSize: 16, lineHeight: 22, bold: true })
    expect(textSizes.display).toEqual({ fontSize: 20, lineHeight: 26, bold: true })
  })

  it('has the new spacing, radius and motion tokens', () => {
    expect(spacing.xxl).toBe(24)
    expect(spacing).toMatchObject({ sm: 4, md: 8, lg: 12, xl: 16 })
    expect(radius).toEqual({ card: 4, chip: 14, sheet: 10 })
    expect(motion).toEqual({ sheetMs: 150, fadeMs: 100, toastMs: 2500, toastBadMs: 4500 })
  })

  it('has the shared surface colours', () => {
    expect(colors).toMatchObject({
      warn: '#8a5a00', warnBg: '#fff3d6', badBg: '#fde8e6', goodBg: '#e3f4e6', infoBg: '#e6edfb',
      chip: '#ffffff', chipSelected: '#234b90', chipBorder: '#98a8cf', sheet: '#ffffff', grab: '#c8d0e6',
      toast: '#19243c', banner: '#7a8dc0'
    })
    expect(colors.focus).toBe(colors.accent)
  })
})

describe('colour literals', () => {
  const here = dirname(fileURLToPath(import.meta.url))
  const appDir = join(here, '..', '..', 'app')
  const roots = [here, join(here, '..', 'screens'), appDir]
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const path = join(dir, name)
      if (path === join(appDir, 'debug')) return []
      if (statSync(path).isDirectory()) return walk(path)
      return path.endsWith('.tsx') && !/\.test\.tsx$/.test(name) ? [path] : []
    })

  it('leaves no hex or rgba literal in ui, screens and app .tsx files (except app/debug)', () => {
    const offenders: string[] = []
    for (const file of roots.flatMap(walk)) {
      readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
        const code = line.replace(/\/\/.*$/, '')
        const hit = code.match(/#[0-9a-fA-F]{3,8}\b|rgba?\(/g)
        if (hit) offenders.push(`${relative(here, file)}:${i + 1} ${hit.join(' ')}`)
      })
    }
    expect(offenders).toEqual([])
  })
})
