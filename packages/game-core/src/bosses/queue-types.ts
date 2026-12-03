export type BossQueueEntry = { key: string; repeats: number }
export type BossList = { name: string; entries: BossQueueEntry[]; loop: boolean }
/** Omitted/null means manual hunts. Cursor is persisted for catch-up/restart. */
export type BossQueue = BossList & { index: number; remaining: number; returnMap: string | null; active: boolean; note?: string; waitUntilMs?: number }

const obj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
export function bossListProblem(v: unknown): string | null {
  if (!obj(v) || typeof v.name !== 'string' || !v.name.trim() || v.name.length > 80 || typeof v.loop !== 'boolean') return 'Expected a queue name and loop switch.'
  if (!Array.isArray(v.entries) || v.entries.length > 100 || v.entries.some(e => !obj(e) || typeof e.key !== 'string' || !e.key.includes(':') || !Number.isSafeInteger(e.repeats) || (e.repeats as number) < 1 || (e.repeats as number) > 100)) return 'Choose up to 100 bosses, each repeated 1–100 times.'
  return null
}
export function bossQueueFieldsProblem(raw: unknown): string | null {
  if (!obj(raw) || !obj(raw.account) || !obj(raw.parties)) return null // base validator reports it
  const lists = raw.account.bossLists
  if (lists !== undefined && (!Array.isArray(lists) || lists.length > 100 || lists.some(v => bossListProblem(v) !== null))) return 'account.bossLists: invalid saved boss list'
  for (const party of Object.values(raw.parties)) {
    if (!obj(party) || party.bossQueue == null) continue
    const q = party.bossQueue
    if (obj(q) && q.waitUntilMs !== undefined && (!Number.isSafeInteger(q.waitUntilMs) || (q.waitUntilMs as number) < 0)) return 'party.bossQueue: invalid wait time'
    if (!obj(q) || bossListProblem(q) !== null || !Number.isSafeInteger(q.index) || (q.index as number) < 0 || (q.index as number) > (q.entries as unknown[]).length || !Number.isSafeInteger(q.remaining) || (q.remaining as number) < 0 || (q.remaining as number) > 100 || typeof q.active !== 'boolean' || !(q.returnMap === null || typeof q.returnMap === 'string') || (q.note !== undefined && typeof q.note !== 'string')) return 'party.bossQueue: invalid queue cursor'
  }
  return null
}
