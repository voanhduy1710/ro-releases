// Checks the web export (stage 7 Task 1) before the exe is packaged around it:
// - dist/ has index.html and canvaskit.wasm (Skia on the web cannot draw without it);
// - every script/stylesheet index.html loads is there, and no source map (.map) is;
// - no native-only module got into the JavaScript bundle: the package names expo-intent-launcher,
//   expo-file-system, expo-notifications, expo-document-picker, or the names their native halves register
//   (each needs a `.web.ts` twin).
// Usage: node scripts/check-web-export.mjs [dist folder]   (default: apps/mobile/dist). Exit code 1 on any problem.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'

// A native-only module in the bundle: its package name (a dev bundle, a leftover import path), or the name its
// native half registers with requireNativeModule('…'), which survives minifying as a string in either quote.
const NATIVE_ONLY = [
  /expo-intent-launcher/,
  /expo-file-system/,
  /expo-notifications/,
  /expo-document-picker/,
  /(["'`])ExpoIntentLauncher\1/,
  /(["'`])(Expo)?FileSystem\1/,
  /(["'`])ExpoNotification\w*\1/,
  /(["'`])ExpoDocumentPicker\1/,
  // expo-clipboard has a web twin; its native name in the bundle would mean the twin was not picked.
  /(["'`])ExpoClipboard\1/
]

/** Every file under `dir`, as paths relative to it. */
function filesUnder(dir, prefix = '') {
  const found = []
  for (const entry of readdirSync(path.join(dir, prefix), { withFileTypes: true })) {
    const relative = path.join(prefix, entry.name)
    if (entry.isDirectory()) found.push(...filesUnder(dir, relative))
    else found.push(relative)
  }
  return found
}

export function checkWebExport(dist, expectedVersion) {
  const problems = []
  if (!existsSync(dist) || !statSync(dist).isDirectory()) return [`${dist} is not a folder: run the web export first`]
  if (!existsSync(path.join(dist, 'index.html'))) problems.push('index.html is missing')
  if (!existsSync(path.join(dist, 'canvaskit.wasm'))) problems.push('canvaskit.wasm is missing')
  const files = filesUnder(dist)
  for (const file of files.filter((name) => name.endsWith('.map'))) problems.push(`${file}: source maps must not ship`)
  const scripts = files.filter((file) => file.endsWith('.js'))
  const manifestVersions = []
  if (scripts.length === 0) problems.push('no JavaScript bundle found')
  for (const file of scripts) {
    const text = readFileSync(path.join(dist, file), 'utf8')
    if (expectedVersion !== undefined) {
      for (const match of text.matchAll(/get\s+manifest\s*\(\)\s*\{\s*return\s*("(?:\\.|[^"\\])*")/g)) {
        try { manifestVersions.push(JSON.parse(JSON.parse(match[1])).version) }
        catch { problems.push(`${file}: embedded Expo manifest is invalid`) }
      }
    }
    for (const pattern of NATIVE_ONLY) {
      const found = pattern.exec(text)
      if (found) problems.push(`${file} contains ${found[0]} (a native-only module in the web bundle)`)
    }
  }
  if (expectedVersion !== undefined && (manifestVersions.length === 0 || manifestVersions.some(version => version !== expectedVersion))) {
    problems.push(`Embedded Expo manifest version does not match ${expectedVersion}`)
  }
  // Every script and stylesheet index.html loads must be in dist (served from the site root, app://game/).
  if (existsSync(path.join(dist, 'index.html'))) {
    const html = readFileSync(path.join(dist, 'index.html'), 'utf8')
    for (const [, ref] of html.matchAll(/<(?:script|link)\s[^>]*?(?:src|href)=["']([^"']+)["']/g)) {
      if (/^(https?:|data:|#)/.test(ref)) continue
      const local = decodeURIComponent(ref.split(/[?#]/)[0].replace(/^\//, ''))
      if (!existsSync(path.join(dist, local))) problems.push(`index.html loads ${ref}, which is not in dist`)
    }
  }
  return problems
}

const isMain = process.argv[1] !== undefined && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)
if (isMain) {
  const dist = path.resolve(process.argv[2] ?? path.join(import.meta.dirname, '..', 'dist'))
  const problems = checkWebExport(dist)
  if (problems.length > 0) {
    for (const problem of problems) console.error(`FAIL ${problem}`)
    process.exit(1)
  }
  console.log(`PASS web export at ${dist}: index.html, canvaskit.wasm, no native-only modules in the bundle`)
}
