import iconv from 'iconv-lite'
import type { GrfSet } from './grf/grf-set.ts'
import { runLub, type LuaTable, type LuaValue } from './lua/lub.ts'
import type { Wanted } from './wanted.ts'

const TABLE_DIR = 'data\\luafiles514\\lua files\\datainfo\\'
const MONSTER_DIR = 'data\\sprite\\몬스터\\'
const ITEM_ICON_DIR = 'data\\texture\\유저인터페이스\\item\\'
const OLD_ITEM_TABLE = 'data\\idnum2itemresnametable.txt'

export interface Resolved {
  /** Path inside the archives, without extension for sprites (add `.spr` / `.act`). */
  path: string
  /** Which lookup found it. */
  via: 'client table' | 'internal name'
}

export interface Unresolved {
  /** Why nothing was found, for the gap report. */
  reason: string
}

/**
 * The client's own id → file name tables, read from the archives. A table that cannot be read is listed in
 * `problems` and lookups fall back to the internal (rAthena) name.
 */
export class ClientNames {
  readonly problems: string[] = []
  private readonly monsterIdByConstant = new Map<string, number>()
  private readonly monsterSpriteById = new Map<number, string>()
  private readonly itemResourceById = new Map<number, string>()

  constructor(private readonly grf: GrfSet) {
    const globals = new Map<string, LuaValue>()
    // npcidentity defines the id constants (JT_PORING = 1002) that jobname uses as keys.
    this.runTable('npcidentity.lub', globals)
    this.runTable('jobname.lub', globals)
    this.runTable('iteminfo.lub', globals)

    for (const [constant, id] of asTable(globals.get('jobtbl'))) {
      if (typeof constant === 'string' && typeof id === 'number') this.monsterIdByConstant.set(constant, id)
    }
    for (const [id, sprite] of asTable(globals.get('JobNameTable'))) {
      if (typeof id === 'number' && typeof sprite === 'string') this.monsterSpriteById.set(id, sprite)
    }
    this.readOldItemTable()
    // The newer table wins where both name an item.
    for (const [id, info] of asTable(globals.get('tbl'))) {
      const resource = asTable(info).get('identifiedResourceName')
      if (typeof id === 'number' && typeof resource === 'string' && resource) this.itemResourceById.set(id, resource)
    }
  }

  /** Sprite of a monster: the client's table by id first, then the lower-cased internal name. */
  monster(wanted: Wanted): Resolved | Unresolved {
    const id = wanted.id ?? this.monsterIdByConstant.get(`JT_${wanted.aegisName.toUpperCase()}`)
    const fromTable = id === undefined ? undefined : this.monsterSpriteById.get(id)
    // A .gr2 table entry is a model, even if a custom archive includes a dummy .gr2.spr Poring copy.
    if (fromTable && /\.gr2$/i.test(fromTable)) {
      return { reason: `the client draws it as a 3D model (${fromTable}); it has no sprite` }
    }
    const hasSprite = (name: string): boolean =>
      this.grf.has(`${MONSTER_DIR}${name}.spr`) && this.grf.has(`${MONSTER_DIR}${name}.act`)
    if (fromTable && hasSprite(fromTable)) return { path: MONSTER_DIR + fromTable.toLowerCase(), via: 'client table' }
    const internal = wanted.aegisName.toLowerCase()
    if (hasSprite(internal)) return { path: MONSTER_DIR + internal, via: 'internal name' }
    return {
      reason: fromTable
        ? `the client's table names sprite "${fromTable}" but the archives have no such sprite`
        : "not in the client's table and no sprite carries the internal name"
    }
  }

  /** Icon of an item: the client's tables by id first, then the internal name. */
  itemIcon(wanted: Wanted): Resolved | Unresolved {
    const fromTable = wanted.id === undefined ? undefined : this.itemResourceById.get(wanted.id)
    if (fromTable && this.grf.has(`${ITEM_ICON_DIR}${fromTable}.bmp`)) {
      return { path: `${ITEM_ICON_DIR}${fromTable}.bmp`, via: 'client table' }
    }
    if (this.grf.has(`${ITEM_ICON_DIR}${wanted.aegisName}.bmp`)) {
      return { path: `${ITEM_ICON_DIR}${wanted.aegisName}.bmp`, via: 'internal name' }
    }
    return {
      reason: fromTable
        ? `the client's table names icon "${fromTable}" but the archives have no such icon`
        : "not in the client's tables and no icon carries the internal name"
    }
  }

  private runTable(fileName: string, globals: Map<string, LuaValue>): void {
    try {
      runLub(this.grf.read(TABLE_DIR + fileName), globals, (raw) => iconv.decode(raw, 'cp949'))
    } catch (error) {
      this.problems.push(`${fileName}: ${(error as Error).message}`)
    }
  }

  /** Lines of `id#resource name#`, the format clients used before iteminfo. */
  private readOldItemTable(): void {
    if (!this.grf.has(OLD_ITEM_TABLE)) {
      this.problems.push(`${OLD_ITEM_TABLE}: not in the archives`)
      return
    }
    for (const line of iconv.decode(this.grf.read(OLD_ITEM_TABLE), 'cp949').split(/\r?\n/)) {
      const match = /^(\d+)#([^#]+)#/.exec(line)
      if (match) this.itemResourceById.set(Number(match[1]), match[2]!)
    }
  }
}

function asTable(value: LuaValue | undefined): LuaTable {
  return value instanceof Map ? value : new Map()
}
