import type { Command } from '@ro-idle/game-core'
import { useCallback, useState } from 'react'
import { dispatch } from '../../store/use-game.ts'
import { Text } from '../../ui/Text.tsx'
import { showToast } from '../../ui/toast-store.ts'

/** A screen's one message line: the last refusal (red); a success is a toast, so `good` is only for a screen's own `say`. */
export interface Note {
  text: string
  good: boolean
}

/**
 * Sends commands through the store and keeps what came of them for the screen's message line. `send` returns true
 * when the command went through; `success` is then said in a toast (nothing when left out). A refusal stays on the
 * message line, in red.
 */
export function useSend(): { note: Note | null; send: (command: Command, success?: string) => boolean; say: (note: Note | null) => void } {
  const [note, say] = useState<Note | null>(null)
  const send = useCallback((command: Command, success?: string): boolean => {
    const error = dispatch(command)
    if (error !== null) say({ text: error.message, good: false })
    else {
      say(null)
      if (success !== undefined) showToast(success, 'good')
    }
    return error === null
  }, [])
  return { note, send, say }
}

/** The message line: nothing while there is nothing to say. */
export function NoteLine({ note }: { note: Note | null }) {
  if (note === null) return null
  return (
    <Text kind="label" tone={note.good ? 'good' : 'bad'} style={{ paddingVertical: 4 }}>
      {note.text}
    </Text>
  )
}
