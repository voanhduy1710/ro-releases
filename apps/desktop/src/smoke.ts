// `--smoke` mode: checks the shell without a human, writes `<userData>/smoke-result.json` (+ `smoke.png`) and quits.
// Run it with an isolated --user-data-dir; see "How to build and run" in apps/desktop/README.md.
import { app } from 'electron'
import type { BrowserWindow } from 'electron'
import { writeFileSync } from 'node:fs'
import path from 'node:path'
import type { SmokeOptions } from './cli-options.ts'

type ConsoleLine = { level: string; message: string; source: string }

export type Smoke = {
  /** Called from main's 'second-instance' handler, after it restored and focused the window. */
  noteSecondInstance(focused: boolean): void
  /** Called once the first loadURL settled (error or not). Runs the checks, holds, then quits. */
  run(loadError: unknown): Promise<void>
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

// Runs inside the page. Uses only the public bridge, as the app would.
const pageChecks = (wasm: string): string => `(async () => {
  const out = { href: location.href, bridge: typeof window.roidle }
  const b = window.roidle
  if (b) {
    out.bridgeKeys = Object.keys(b).sort()
    out.appVersion = b.appVersion
    out.bridgeFrozen = Object.isFrozen(b)
  }
  try {
    const r = await fetch(${JSON.stringify(wasm)})
    out.wasmStatus = r.status
    out.wasmContentType = r.headers.get('content-type')
    const buf = await r.arrayBuffer()
    out.wasmBytes = buf.byteLength
    out.wasmValid = WebAssembly.validate(buf)
  } catch (e) { out.wasmError = String(e) }
  try {
    out.missingFileStatus = (await fetch('no-such-file.js')).status
  } catch (e) { out.missingFileError = String(e) }
  if (b) {
    try {
      const text = 'smoke ' + Date.now() + ' ' + 'x'.repeat(100000)
      await b.save.write('smoke', text)
      out.saveRoundTrip = (await b.save.read('smoke')) === text
      await b.save.remove('smoke')
      out.saveRemoved = (await b.save.read('smoke')) === null
    } catch (e) { out.saveError = String(e) }
    try { await b.save.write('../x', 'x'); out.badNameRefused = false } catch { out.badNameRefused = true }
    try { out.updateCheck = await b.update.check() } catch (e) { out.updateError = String(e) }
  }
  out.title = document.title
  out.text = (document.body && document.body.innerText || '').slice(0, 600)
  return out
})()`

export function createSmoke(win: BrowserWindow, opts: SmokeOptions, outDir: string, flushedMarker: () => boolean): Smoke {
  const started = Date.now()
  const consoleLines: ConsoleLine[] = []
  const result: Record<string, unknown> = { startedAt: new Date(started).toISOString(), options: opts }
  let quitStart = 0
  let written = false

  const write = (): void => {
    if (written) return
    written = true
    result.console = consoleLines
    result.consoleErrors = consoleLines.filter((l) => l.level === 'error').length
    writeFileSync(path.join(outDir, 'smoke-result.json'), JSON.stringify(result, null, 2))
  }

  win.webContents.on('console-message', (event) => {
    consoleLines.push({ level: event.level, message: event.message, source: `${event.sourceId}:${event.lineNumber}` })
  })
  win.webContents.on('did-fail-load', (_e, code, description, url) => {
    result.failedLoads = [...((result.failedLoads as unknown[]) ?? []), { code, description, url }]
  })
  win.webContents.on('preload-error', (_e, preloadPath, error) => {
    result.preloadError = `${preloadPath}: ${String(error)}`
  })
  win.webContents.on('render-process-gone', (_e, details) => {
    result.renderProcessGone = details.reason
  })

  const hardStop = setTimeout(() => {
    result.timedOut = true
    write()
    app.exit(2)
  }, opts.timeoutMs)

  app.on('will-quit', () => {
    clearTimeout(hardStop)
    result.quitMs = Date.now() - quitStart
    result.flushHandlerCalled = flushedMarker()
    write()
  })

  return {
    noteSecondInstance(focused) {
      result.secondInstance = { at: Date.now() - started, focused }
    },
    async run(loadError) {
      if (loadError) result.loadError = String(loadError)
      try {
        let rendered = false
        const sel = JSON.stringify(opts.waitFor)
        // Leave 10 s of the hard stop for the checks, but always wait at least 1 s for the page.
        const renderWaitMs = Math.max(1000, opts.timeoutMs - 10_000)
        while (!rendered && Date.now() - started < renderWaitMs) {
          rendered = Boolean(
            await win.webContents.executeJavaScript(`(() => { const e = document.querySelector(${sel}); return !!e && e.childElementCount > 0 })()`)
          )
          if (!rendered) await sleep(250)
        }
        result.rendered = rendered
        result.renderedAfterMs = Date.now() - started
        // Let late work (CanvasKit, first frames) settle before looking.
        await sleep(3000)
        result.page = await win.webContents.executeJavaScript(pageChecks(opts.wasm))
        const content = win.getContentBounds()
        result.window = {
          content,
          outer: win.getBounds(),
          portrait: content.height > content.width,
          ratio: content.width / content.height,
          menuBar: win.isMenuBarVisible(),
          title: win.getTitle()
        }
        const image = await win.webContents.capturePage()
        writeFileSync(path.join(outDir, 'smoke.png'), image.toPNG())
        result.screenshot = path.join(outDir, 'smoke.png')
      } catch (error) {
        result.error = String(error)
      }
      console.log('[ro-idle] smoke checks done')
      if (opts.holdMs > 0) await sleep(opts.holdMs)
      quitStart = Date.now()
      // The checks are done and a clean quit is requested: the hard stop must not cut the quit flow short.
      clearTimeout(hardStop)
      app.quit()
    }
  }
}
