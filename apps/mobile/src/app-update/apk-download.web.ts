import type { AvailableUpdate, ReleaseConfig } from './update-source.ts'

export const canInstallApk = false
export async function downloadApk(_update: AvailableUpdate, _config: ReleaseConfig, _onProgress: (fraction: number) => void): Promise<string> {
  throw new Error('APK updates are available in the Android app')
}
export async function installApk(_uri: string): Promise<void> {
  throw new Error('APK updates are available in the Android app')
}
