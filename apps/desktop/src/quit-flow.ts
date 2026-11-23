export type QuitFlowDeps = {
  requestFlush(): Promise<void>
  timeoutMs: number
  quit(): void
  setTimer(fn: () => void, ms: number): unknown
  clearTimer(handle: unknown): void
}

export type QuitFlow = {
  onBeforeQuit(): 'prevent' | 'allow'
  onWindowClose(): 'prevent' | 'allow'
  /**
   * The page has just been flushed by someone else (the updater, right before quitAndInstall): the next quit or
   * close goes through at once, with no second flush racing the installer. Ignored while a flush is under way.
   */
  markFlushed(): void
}

/**
 * Pure sequencing of "save, then quit". The first quit or close event starts the flush; every event is
 * prevented until the flush settles (or the timeout passes); then quit() is called once and all events are allowed.
 */
export function createQuitFlow(deps: QuitFlowDeps): QuitFlow {
  let state: 'idle' | 'flushing' | 'done' = 'idle'
  let timer: unknown

  const finish = (): void => {
    if (state === 'done') return
    state = 'done'
    deps.clearTimer(timer)
    deps.quit()
  }

  const handle = (): 'prevent' | 'allow' => {
    if (state === 'done') return 'allow'
    if (state === 'idle') {
      state = 'flushing'
      timer = deps.setTimer(finish, deps.timeoutMs)
      try {
        deps.requestFlush().then(finish, finish)
      } catch {
        finish()
      }
    }
    return 'prevent'
  }

  return {
    onBeforeQuit: handle,
    onWindowClose: handle,
    markFlushed() {
      if (state === 'idle') state = 'done'
    }
  }
}
