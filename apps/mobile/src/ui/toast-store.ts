import { AccessibilityInfo, Platform } from 'react-native'
import { createElement, useLayoutEffect, useState, type ComponentType } from 'react'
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

/** Shows one short message; a newer one replaces the older and restarts the hide timer. A bad (refusal) toast stays longer. */
export function showToast(text: string, tone: ToastTone = 'info'): void {
  clearTimer()
  toastStore.setState({ current: { id: nextId++, text, tone } })
  timer = setTimeout(hideToast, tone === 'bad' ? motion.toastBadMs : motion.toastMs)
  // iOS ignores live regions, so say it through the platform there; Android's live region would read it twice.
  if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(text)
}

export function hideToast(): void {
  clearTimer()
  toastStore.setState({ current: null })
}

export function useToast(): ToastState['current'] {
  return useStore(toastStore, (s) => s.current)
}

/* Toast layers. RN modals paint above the root ToastHost, so each open Sheet and Popup draws its own ToastHost and
 * registers a layer here; only the host of the newest open layer (or the root host, when none is open) shows the
 * toast, so it is visible above the modal and never twice. */
const layerStore = createStore<{ layers: number[] }>(() => ({ layers: [] }))
let nextLayer = 1

/** For a modal: registers a toast layer while `open`; pass the returned id to its `<ToastHost layer={id} />`. */
export function useToastLayer(open: boolean): number {
  const [id] = useState(() => nextLayer++)
  useLayoutEffect(() => {
    if (!open) return
    layerStore.setState((s) => ({ layers: [...s.layers, id] }))
    return () => layerStore.setState((s) => ({ layers: s.layers.filter((layer) => layer !== id) }))
  }, [open, id])
  return id
}

/** The newest open toast layer, or undefined when no modal is open (the root host's turn). */
export function useTopToastLayer(): number | undefined {
  return useStore(layerStore, (s) => s.layers[s.layers.length - 1])
}

/** Whether a sheet or popup is open at this moment (also one that opened in the commit under way). */
export const modalIsOpen = (): boolean => layerStore.getState().layers.length > 0

/* Sheet and Popup draw the toast through this slot instead of importing Toast.tsx, so a Popup does not pull the
 * host's preferences and safe-area modules into every screen that shows one. Toast.tsx fills it when loaded. */
let modalHost: ComponentType<{ layer: number }> | null = null
export function setModalToastHost(host: ComponentType<{ layer: number }>): void { modalHost = host }

/** The ToastHost for an open modal's layer; nothing until Toast.tsx is loaded (as the app root does). */
export function ModalToastHost({ layer }: { layer: number }) {
  return modalHost ? createElement(modalHost, { layer }) : null
}
