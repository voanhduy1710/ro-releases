import * as FileSystem from 'expo-file-system/legacy'
import { startActivityAsync } from 'expo-intent-launcher'
import { fetch as nativeFetch } from 'expo/fetch'
import { createApkDownloader } from './download-engine.ts'
import type { AvailableUpdate, ReleaseConfig } from './update-source.ts'

export const canInstallApk = true

export async function downloadApk(update: AvailableUpdate, config: ReleaseConfig, onProgress: (fraction: number) => void): Promise<string> {
  if (FileSystem.cacheDirectory === null) throw new Error('The download cache is unavailable')
  return createApkDownloader({
    config, cacheUri: FileSystem.cacheDirectory,
    async download(url, path, headers, progress) {
      const task = FileSystem.createDownloadResumable(url, path, { headers }, (event) => progress(event.totalBytesExpectedToWrite > 0 ? event.totalBytesWritten / event.totalBytesExpectedToWrite : 0))
      const result = await task.downloadAsync()
      if (result === undefined) throw new Error('Download interrupted')
      return { status: result.status, uri: result.uri }
    },
    async redirect(url, headers) {
      // Expo SDK 58 NativeRequest.kt disables OkHttp redirects for MANUAL. RN's global fetch does not.
      const response = await nativeFetch(url, { headers, redirect: 'manual' })
      return response.status === 302 || response.status === 307 ? response.headers.get('Location') : null
    },
    async size(uri) {
      const info = await FileSystem.getInfoAsync(uri)
      return info.exists && !info.isDirectory ? info.size : -1
    },
    remove: (uri) => FileSystem.deleteAsync(uri, { idempotent: true })
  })(update, onProgress)
}

/** Grant the installer read access to a content URI instead of exposing the private file URI. */
export async function installApk(uri: string): Promise<void> {
  const contentUri = await FileSystem.getContentUriAsync(uri)
  await startActivityAsync('android.intent.action.VIEW', {
    data: contentUri, type: 'application/vnd.android.package-archive', flags: 0x10000001
  })
}
