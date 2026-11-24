import { join } from 'node:path'
import { existsSync } from 'node:fs'
import { GrfArchive, normalizeName } from './grf-archive.ts'

/** Several archives searched in priority order: the first archive that has a file wins. */
export class GrfSet {
  private readonly archives:GrfArchive[]
  constructor(archives: readonly GrfArchive[]) {this.archives=[...archives]}

  static open(directory: string, archiveNames: readonly string[], optionalFallbacks: readonly string[] = []): GrfSet {
    const opened: GrfArchive[] = []
    try {
      for (const name of [...archiveNames, ...optionalFallbacks.filter((name) => existsSync(join(directory, name)))]) {
        opened.push(GrfArchive.open(join(directory, name)))
      }
      return new GrfSet(opened)
    } catch (error) {
      for (const archive of opened) archive.close()
      throw error
    }
  }

  /** Add palette-only sources after standard archives, retaining ownership of every handle until close(). */
  includeOptionalArchives(directory:string,names:readonly string[],after:number):void {
    const opened:GrfArchive[]=[]
    try{
      for(const name of names)if(existsSync(join(directory,name)))opened.push(GrfArchive.open(join(directory,name)))
      this.archives.splice(after,0,...opened)
    }catch(error){for(const archive of opened)archive.close();throw error}
  }

  close(): void {
    for (const archive of this.archives) archive.close()
  }

  /** The archive a read of this name would come from. */
  source(name: string): GrfArchive | undefined {
    return this.archives.find((archive) => archive.has(name))
  }

  has(name: string): boolean {
    return this.source(name) !== undefined
  }

  read(name: string): Buffer {
    const archive = this.source(name)
    if (!archive) throw new Error(`${name} not found in ${this.archives.map((a) => a.path).join(', ')}`)
    return archive.read(name)
  }

  /** Every distinct file name across the archives, as stored by the highest-priority archive that has it. */
  list(): string[] {
    const names = new Map<string, string>()
    for (const archive of this.archives) {
      for (const name of archive.list()) {
        const key = normalizeName(name)
        if (!names.has(key)) names.set(key, name)
      }
    }
    return [...names.values()]
  }
}
