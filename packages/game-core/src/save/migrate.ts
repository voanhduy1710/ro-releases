import { fromVersion1 } from './migrate-v1.ts'
import { fromVersion2 } from './migrate-v2.ts'
import { fromVersion3 } from './migrate-v3.ts'

/**
 * Save format version written by this build. The last release tells a save it cannot open ("update the game") from a
 * damaged one by this number alone, so raise it by one, and add the step from the old version to `migrations`, when
 * that release would refuse a save of this build, or would load it and lose or misread something. A new field it
 * ignores without harm needs no new number. Several changes between two releases share one number.
 *
 * `released-save.test.ts` fails for the first case: it compares the check of this build with the frozen check of the
 * last release (limits, list lengths, words, kinds of value, missing fields) and names in its first comment what it
 * cannot find. It looks at the check only: whether an old release misreads a save it accepts is for you to judge.
 */
export const CURRENT_SAVE_VERSION = 5

/** Turns a save of one version into a save of the next. It gets and returns plain parsed JSON. */
export type Migration = (old: unknown) => unknown

/** `migrations[n]` turns a version `n` save into a version `n + 1` save. */
export type Migrations = Readonly<Record<number, Migration>>

/**
 * Version 1 was stage 2's format. Version 2 is stage 3's: until the first release every change of stage 3 to the
 * shape of the state goes into the one step from 1 to 2 (`migrate-v1.ts`). Version 3 is stage 4's: until its first
 * release every change of stage 4 goes into the one step from 2 to 3 (`migrate-v2.ts`). Version 4 is stage 5's
 * (skills): its changes are the one step from 3 to 4 (`migrate-v3.ts`); releases 0.2.0 to 0.2.2 write it.
 * Version 5 is release 0.3.0's. Every version 4 save already has its shape, so the step changes nothing. The number
 * went up because a version 4 release refuses the longer `homunculusSample.outMs` (`background/shape.ts`) and does
 * not know roaming, loadouts, saved parties, the boss queue or mercenary samples.
 */
export const migrations: Migrations = { 1: fromVersion1, 2: fromVersion2, 3: fromVersion3, 4: (old) => old }

export type MigrateResult = { value: unknown } | { error: 'newerVersion' | 'invalid'; detail: string }

/**
 * Brings parsed save data up to `current`, one step at a time from the version it was written in. A missing step
 * is an error: skipping it would hand the game a save in a shape it does not expect. The runner writes the new
 * version number after each step, so a step cannot forget to.
 */
export function migrate(raw: unknown, table: Migrations = migrations, current: number = CURRENT_SAVE_VERSION): MigrateResult {
  if (!isPlainObject(raw)) return { error: 'invalid', detail: 'the save is not an object' }
  const version = raw.version
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 0) {
    return { error: 'invalid', detail: 'version: expected a whole number of 0 or more' }
  }
  if (version > current) {
    return {
      error: 'newerVersion',
      detail: `the save is version ${version}; this build of the game reads up to version ${current}. Update the game to load it.`
    }
  }

  let save: Record<string, unknown> = raw
  for (let from = version; from < current; from++) {
    const step = table[from]
    if (typeof step !== 'function') return { error: 'invalid', detail: `there is no migration from version ${from} to ${from + 1}` }
    let next: unknown
    try {
      next = step(save)
    } catch (thrown) {
      const reason = thrown instanceof Error ? thrown.message : String(thrown)
      return { error: 'invalid', detail: `the migration from version ${from} failed: ${reason}` }
    }
    if (!isPlainObject(next)) return { error: 'invalid', detail: `the migration from version ${from} did not return an object` }
    save = { ...next, version: from + 1 }
  }
  return { value: save }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
