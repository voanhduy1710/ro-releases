import { withBossTimers } from '../bosses/timer-shape.ts'
import { withCompanionFields } from '../companions/shape.ts'
import { emptyBackground, partyHash } from '../background/rates.ts'
import { mixSeed } from '../rng.ts'

type Json = Record<string, unknown>

const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value)

/**
 * A version 2 save (stage 3) made into a version 3 save (stage 4). It works on plain parsed JSON and copies what
 * it changes; a part that is not shaped as expected is left alone for the shape check to name.
 *
 * - Every party gains `useKafra: true` (stage 4 Task 10), `wipeFreeFightMs: 0` (stage 4 Task 4: fighting time
 *   since the last wipe, toward setting the wipe streak back to 0) and an empty `background` record (stage 4 Task 6:
 *   no measured rates yet; its seed mixed from the save's `rngState` and the party's id).
 * - Every character gains `jobChange: null`, `rebornFrom: null` and `copiedSkill: null` (stage 5 Task 14).
 * - Boss timers get their stage 6 fields (`withBossTimers`, bosses/timer-shape.ts; stage 6 Task 3), and every party
 *   gains `bossOrder: null` (no boss hunt; stage 6 Task 3, bosses/hunt.ts).
 * - The account gains `pets: {}` and `tameOrders: []`, every character `petId`, `homunculus`, `mercenary` and
 *   `mercenaryOrder` of null and `mercenaryLoyalty` of 0 with each guild (`withCompanionFields`, companions/shape.ts;
 *   stage 6 Tasks 4b, 5, 6).
 *
 * Version 3 grows during stage 4: every later change of that stage to the shape of the state goes into this one
 * step, until the first release that writes version 3.
 */
export function fromVersion2(old: unknown): unknown {
  if (!isObject(old) || !isObject(old.parties)) return old
  const parties: Json = {}
  const rngState = typeof old.rngState === 'number' ? old.rngState : 0
  for (const [id, party] of Object.entries(old.parties)) {
    parties[id] = isObject(party)
      ? { useKafra: true, wipeFreeFightMs: 0, background: emptyBackground(mixSeed(rngState, partyHash(id))), bossOrder: null, ...party }
      : party
  }
  old = withJobChangeFields(old)
  if (!isObject(old)) return old
  old = withCompanionFields(old)
  if (!isObject(old)) return old
  const withBosses = withBossTimers(old)
  return { ...withAutoSellKeep({ ...withBosses }), parties }
}

/** Stage 4 Task 8: every auto-sell rule gains `keep: 0` (sell all), unless it already has one. */
function withAutoSellKeep(old: Json): Json {
  const account = old.account
  if (!isObject(account) || !Array.isArray(account.autoSellRules)) return old
  const autoSellRules = account.autoSellRules.map((rule: unknown) => (isObject(rule) ? { keep: 0, ...rule } : rule))
  return { ...old, account: { ...account, autoSellRules } }
}

/** Stage 5 Task 14: every character gains `jobChange`, `rebornFrom` and `copiedSkill`, all null, unless it has them. */
function withJobChangeFields(old: Json): Json {
  if (!isObject(old.characters)) return old
  const characters: Json = {}
  for (const [id, character] of Object.entries(old.characters)) {
    characters[id] = isObject(character) ? { jobChange: null, rebornFrom: null, copiedSkill: null, ...character } : character
  }
  return { ...old, characters }
}
