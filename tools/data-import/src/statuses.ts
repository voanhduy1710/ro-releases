import type { Status } from '@ro-idle/game-data'
import type { Reference } from './reference.ts'
import { enabledKeys, loadYamlDb, mergeRows, num, str, type YamlRow } from './yaml-db.ts'

const STATUS_DB = 'db/status.yml'

/**
 * Every status change of the Pre-Renewal status database, with every field the reference gives.
 * The database is the shared file's own entries followed by its imports; a later entry with the same name changes
 * the earlier one field by field.
 */
export function importStatuses(ref: Reference): Status[] {
  return mergeRows(loadYamlDb(ref, STATUS_DB).rows, 'Status').map(toStatus)
}

function toStatus(row: YamlRow): Status {
  const opt1 = str(row, 'Opt1', 'None')
  const script = str(row, 'Script', '')
  return {
    name: str(row, 'Status', ''),
    icon: str(row, 'Icon', 'EFST_BLANK'),
    durationLookup: str(row, 'DurationLookup', '') || null,
    states: enabledKeys(row, 'States'),
    calcFlags: enabledKeys(row, 'CalcFlags'),
    opt1: opt1 === 'None' ? null : opt1,
    opt2: enabledKeys(row, 'Opt2'),
    opt3: enabledKeys(row, 'Opt3'),
    options: enabledKeys(row, 'Options'),
    flags: enabledKeys(row, 'Flags'),
    minRate: num(row, 'MinRate', 0),
    minDuration: num(row, 'MinDuration', 1),
    fail: enabledKeys(row, 'Fail'),
    endOnStart: enabledKeys(row, 'EndOnStart'),
    endReturn: enabledKeys(row, 'EndReturn'),
    endOnEnd: enabledKeys(row, 'EndOnEnd'),
    script: script === '' ? null : script
  }
}
