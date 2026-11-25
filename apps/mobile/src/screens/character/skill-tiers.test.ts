import { describe, expect, it } from 'vitest'
import { descriptionLines } from './skill-tiers.ts'

describe('descriptionLines', () => {
  it('keeps the general lines and only the current and next level lines', () => {
    const lines = ['Type: Offensive', 'Effect: Hit hard.', '[Lv 1]: +Atk 130%', '[Lv 2]: +Atk 160%', '[LV 3] 190%', '[Level 4]: 220%']
    expect(descriptionLines(lines, 2, 3)).toEqual(['Type: Offensive', 'Effect: Hit hard.', '[Lv 2]: +Atk 160%', '[LV 3] 190%'])
    expect(descriptionLines(lines, 0, 1)).toEqual(['Type: Offensive', 'Effect: Hit hard.', '[Lv 1]: +Atk 130%'])
  })
})
