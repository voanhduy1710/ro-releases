// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const opened = vi.hoisted(() => [] as string[])
vi.mock('../../ui/more-target.ts', () => ({ useOpenMore: () => (section: string) => void opened.push(section) }))

import { saveStatus } from '../../save/save-status.ts'
import { notSavedText } from '../../save/when-text.ts'
import { NotSavedStrip } from './NotSavedStrip.tsx'

afterEach(cleanup)

const at = (day: number, hour: number, minute: number): number => new Date(2026, 11, day, hour, minute).getTime()

describe('the line on the Fight page while the game cannot be saved', () => {
  it('is there only while saving fails, and leads to Save in More', () => {
    render(<NotSavedStrip />)
    expect(screen.queryByTestId('not-saved')).toBeNull()
    act(() => saveStatus.setState({ lastProblem: 'The game could not be saved.', lastSavedAtWallMs: new Date().setHours(0, 0, 0, 0) }))
    expect(screen.getByTestId('not-saved').textContent).toBe('Not saved since 00:00')
    fireEvent.click(screen.getByTestId('not-saved'))
    expect(opened).toEqual(['save'])
    act(() => saveStatus.setState({ lastProblem: null }))
    expect(screen.queryByTestId('not-saved')).toBeNull()
  })

  it('names the day when it was not today, and says when nothing was ever saved', () => {
    expect(notSavedText(at(26, 14, 5), at(26, 15, 0))).toBe('Not saved since 14:05')
    expect(notSavedText(at(25, 14, 5), at(26, 0, 10))).toBe('Not saved since yesterday 14:05')
    expect(notSavedText(at(20, 14, 5), at(26, 0, 10))).toBe('Not saved since 20 Dec 14:05')
    expect(notSavedText(null, at(26, 0, 10))).toBe('Not saved on this device yet')
  })
})
