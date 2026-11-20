import '@expo/metro-runtime'
import { LoadSkiaWeb } from '@shopify/react-native-skia/lib/module/web'
import { App } from 'expo-router/build/qualified-entry'
import { renderRootComponent } from 'expo-router/build/renderRootComponent'

// Web entry (browser now, the exe in stage 7). Skia draws through CanvasKit there, a WebAssembly file that must
// finish loading before any screen that uses Skia is shown. CanvasKit would look for the file beside the script
// bundle; it is served from the site root (public/canvaskit.wasm), so it is pointed there.
LoadSkiaWeb({ locateFile: (file) => `/${file}` }).then(() => renderRootComponent(App))
