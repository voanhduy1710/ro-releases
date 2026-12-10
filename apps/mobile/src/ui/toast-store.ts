import { useStore } from 'zustand'
import { createStore } from 'zustand/vanilla'
import { motion } from './theme.ts'

export type ToastTone = 'info' | 'good' | 'bad'
export interface ToastState { current: { id: number; text: string; tone: ToastTone } | null }

export const toastStore = createStore<ToastState>(() => ({ current: null }))
let nextId = 1
let timer: ReturnType<typeof setTimeout> | undefined

function clearTimer(): void {
  if (timer !== undefined) clearTimeout(timer)
  timer = undefined
}

/** Shows one short message; a newer one replaces the older and restarts the hide timer. */
export function showToast(text: string, tone: ToastTone = 'info'): void {
  clearTimer()
  toastStore.setState({ current: { id: nextId++, text, tone } })
  timer = setTimeout(hideToast, motion.toastMs)
}

export function hideToast(): void {
  clearTimer()
  toastStore.setState({ current: null })
}

export function useToast(): ToastState['current'] {
  return useStore(toastStore, (s) => s.current)
}
