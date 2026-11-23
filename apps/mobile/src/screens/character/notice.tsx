import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import type { Command } from '@ro-idle/game-core'
import { dispatch } from '../../store/use-game.ts'
import { Text } from '../../ui/Text.tsx'

interface Notice {
  /** The last refusal in plain words, or null. */
  text: string | null
  /** Sends a command; true when it went through. A refusal is kept in `text`, a success clears it. */
  send(command: Command): boolean
  /** Shows or clears a message of the screen's own (a half-finished rule). */
  say(text: string | null): void
}

const NoticeContext = createContext<Notice | null>(null)

/** Holds the one message line of the Character screen and the way to send commands through it, so no refusal goes unseen. */
export function NoticeProvider({ children }: { children: ReactNode }) {
  const [text, say] = useState<string | null>(null)
  const value = useMemo<Notice>(
    () => ({
      text,
      say,
      send(command) {
        const error = dispatch(command)
        say(error === null ? null : error.message)
        return error === null
      }
    }),
    [text]
  )
  return <NoticeContext.Provider value={value}>{children}</NoticeContext.Provider>
}

export function useNotice(): Notice {
  const notice = useContext(NoticeContext)
  if (notice === null) throw new Error('useNotice needs a NoticeProvider above it.')
  return notice
}

/** The message line: nothing while there is nothing to say. Shown on the screen and again inside popups. */
export function NoticeLine() {
  const { text } = useNotice()
  if (text === null) return null
  return (
    <Text kind="label" tone="bad" style={{ paddingVertical: 4 }}>
      {text}
    </Text>
  )
}
