export type DesktopUpdateState =
  | { kind: 'idle' | 'checking' | 'current' | 'failed'; message?: string }
  | { kind: 'available'; version: string; notes: string }
  | { kind: 'downloading'; percent: number }
  | { kind: 'ready'; version: string }

/** The `window.roidle` bridge the preload exposes to the page. */
export type RoidleBridge = {
  appVersion: string
  save: {
    read(name: string): Promise<string | null>
    write(name: string, text: string): Promise<void>
    remove(name: string): Promise<void>
    /** Renames `from` to `to` (replacing `to`) in one step; nothing when there is no `from`. */
    rename(from: string, to: string): Promise<void>
  }
  update: {
    check(): Promise<DesktopUpdateState>
    install(): Promise<void>
    onState(listener: (state: DesktopUpdateState) => void): () => void
  }
  notify(title: string, body: string): void
  onBeforeQuit(flush: () => Promise<void>): void
}
