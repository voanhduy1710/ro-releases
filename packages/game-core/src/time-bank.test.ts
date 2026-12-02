import { expect, it } from 'vitest'
import { creditTimeBank, spendTimeBank, type BankTuning } from './time-bank.ts'
import { createNewGame } from './engine/new-game.ts'
import { addCharacter, debugGame, farmAt } from './engine/test-kit.ts'
import { loadTestData } from './data/test-data.ts'
import { openDraft } from './engine/draft.ts'
import { applyAutoSell } from './storage/auto-sell.ts'
import { applyCommand } from './engine/commands.ts'
import { parseSave, serializeSave } from './save/serialize.ts'
const data = loadTestData()
const config: BankTuning = { enabled: true, capMs: 21_600_000, playedCreditPercent: 200, rewardPercent: 70 }
it('keeps unapproved bank disabled, with no new fields or deductions in normal saves', () => {
  const s = createNewGame(3)
  expect(creditTimeBank(s, 3_600_000, 'played')).toBe(s)
  expect(creditTimeBank(s, 3_600_000, 'overflow')).toBe(s)
  expect(applyCommand(s, data, { kind: 'spendTimeBank', ms: 60_000 }).state).toBe(s)
  expect(parseSave(serializeSave(s))).toEqual({ state: s })
})
it('caps both credit sources, preserves fractional credit across slices, and round-trips v4', () => {
  const s = createNewGame(3)
  const earned = creditTimeBank(s, 3_600_000, 'played', config)
  expect(earned.account.timeBank?.balanceMs).toBe(7_200_000)
  const full = creditTimeBank(earned, 99_000_000, 'overflow', config)
  expect(full.account.timeBank?.balanceMs).toBe(config.capMs)
  const small = { ...config, playedCreditPercent: 33 }
  let sliced = s
  for (let i = 0; i < 100; i++) sliced = creditTimeBank(sliced, 1, 'played', small)
  expect(sliced).toEqual(creditTimeBank(s, 100, 'played', small))
  expect(parseSave(serializeSave(sliced))).toEqual({ state: sliced })
})
it('redeems once, preserves settings and input, reports rewards, refuses overspending and replays deterministically', () => {
  let s = farmAt(addCharacter(debugGame(65), data, { job: 'Knight', baseLevel: 99, jobLevel: 50, gear: ['Claymore'] }).state, data, 'prt_fild08')
  s = creditTimeBank(s, 120_000, 'overflow', config)
  const before = JSON.stringify(s)
  const spent = spendTimeBank(s, data, 60_000, config)
  expect(spent.error).toBeNull()
  expect(spent.state.clockMs).toBe(s.clockMs + 60_000)
  expect(spent.state.account.timeBank?.balanceMs).toBe(60_000)
  expect(spent.state.settings).toEqual(s.settings)
  expect(spent.summary?.parties.p1!.kills).toBeGreaterThan(0)
  expect(spendTimeBank(s, data, 60_000, config)).toEqual(spent)
  expect(JSON.stringify(s)).toBe(before)
  expect(spendTimeBank(spent.state, data, 60_001, config).error).not.toBeNull()
  expect(parseSave(serializeSave(spent.state))).toEqual({ state: spent.state })
})
it('pays the proposed 70% on a whole auto-sale, leaves ordinary sale values unchanged', () => {
  const s = createNewGame(3), id = data.itemByName('Jellopy')!.id
  const base = { ...s, account: { ...s.account, storage: { ...s.account.storage, stacks: { [id]: 1000 } }, autoSellRules: [{ itemId: id, keep: 0 }] } }
  const normal = openDraft(base)
  const bank = openDraft({ ...base, settings: { ...base.settings, bankZenyPercent: 70 } })
  const paid = applyAutoSell(normal, data, id, 0)!
  const discounted = applyAutoSell(bank, data, id, 0)!
  expect(discounted.zeny).toBe(Math.trunc(paid.zeny * 70 / 100))
  expect(bank.state.account.zeny).toBe(discounted.zeny)
})
