import type { AvailableUpdate } from './update-source.ts'

export interface InstallDeps {
  download(update: AvailableUpdate, progress: (fraction: number) => void): Promise<string>
  save(): Promise<boolean>
  install(uri: string): Promise<void>
}

/** The installer may suspend/kill this app: the game must be saved before handing over the APK. */
export async function installUpdate(update: AvailableUpdate, deps: InstallDeps, progress: (fraction: number) => void): Promise<void> {
  const uri = await deps.download(update, progress)
  if (!(await deps.save())) throw new Error('The game could not be saved; update cancelled. Try Save now first.')
  await deps.install(uri)
}
