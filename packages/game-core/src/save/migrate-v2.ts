type Json = Record<string, unknown>

const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value)

/**
 * A version 2 save (stage 3) made into a version 3 save (stage 4). It works on plain parsed JSON and copies what
 * it changes; a part that is not shaped as expected is left alone for the shape check to name.
 *
 * - Every party gains `useKafra: true` (stage 4 Task 10).
 *
 * Version 3 grows during stage 4: every later change of that stage to the shape of the state goes into this one
 * step, until the first release that writes version 3.
 */
export function fromVersion2(old: unknown): unknown {
  if (!isObject(old) || !isObject(old.parties)) return old
  const parties: Json = {}
  for (const [id, party] of Object.entries(old.parties)) parties[id] = isObject(party) ? { useKafra: true, ...party } : party
  return { ...old, parties }
}
