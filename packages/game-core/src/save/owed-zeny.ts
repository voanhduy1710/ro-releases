import type { DropResult } from './drop-removed-art.ts'
import { tuning } from '../tuning.ts'

type Json = Record<string, unknown>
const isObject = (value: unknown): value is Json => value !== null && typeof value === 'object' && !Array.isArray(value)

/**
 * Repair after 0.3.0: a party whose rates were thrown away while it owed zeny for time off the screen (Mammonite) kept
 * the whole sum as its `carry.zeny`, where the save check accepts only a fraction (background/rates.ts
 * `withOwedZenyPaid` is the repair of that). The debt is paid here as at the end of a chunk: from the shared purse, never
 * below 0, and the fraction stays. Runs before the check, which stays as strict as it was: a debt above
 * `tuning.maxOwedZeny`, zeny owed TO a party, or any other fault is still refused. The input is changed only in a copy;
 * a save without such a debt comes back as it is. Idempotent. Empty parties are settled by `parseSave` itself.
 */
export function payOwedZeny(given: DropResult): DropResult {
  const save = given.value
  if (!isObject(save) || !isObject(save.account) || !isObject(save.parties)) return given
  let purse = save.account.zeny
  if (typeof purse !== 'number' || !(purse >= 0)) return given
  const repairs: string[] = []
  const parties = { ...save.parties }
  for (const [id, party] of Object.entries(save.parties)) {
    if (!isObject(party) || !Array.isArray(party.members) || party.members.length === 0) continue
    if (!isObject(party.background) || !isObject(party.background.carry)) continue
    const owed = party.background.carry.zeny
    if (typeof owed !== 'number' || !(owed <= -1 && owed >= -tuning.maxOwedZeny)) continue
    const whole = -Math.trunc(owed)
    const paid = Math.min(whole, purse)
    purse -= paid
    parties[id] = { ...party, background: { ...party.background, carry: { ...party.background.carry, zeny: owed + whole } } }
    repairs.push(`Paid ${paid === whole ? '' : `${paid} of `}${whole} zeny that party ${String(party.name)} still owed`)
  }
  if (repairs.length === 0) return given
  return { value: { ...save, account: { ...save.account, zeny: purse }, parties }, repairs: [...given.repairs, ...repairs] }
}
