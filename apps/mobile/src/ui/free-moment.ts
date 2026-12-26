import { useEffect, useState } from 'react'
import { modalIsOpen, useTopToastLayer } from './toast-store.ts'

/**
 * For a window the app opens by itself: true once it is `wanted` and no sheet or popup is open, so that it never comes
 * up in the middle of another question; then it stays true until it is no longer wanted (its own popup is open then).
 */
export function useFreeMoment(wanted: boolean): boolean {
  const [open, setOpen] = useState(false)
  const free = useTopToastLayer() === undefined
  useEffect(() => {
    if (!wanted) setOpen(false)
    else if (free && !modalIsOpen()) setOpen(true)
  }, [wanted, free])
  return wanted && open
}
