import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { advance } from '../engine/advance.ts'
import { applyCommand } from '../engine/commands.ts'
import { openDraft, storeItem } from '../engine/draft.ts'
import { addCharacter, debugGame, farmAt, KNIGHT, play, withCharacter } from '../engine/test-kit.ts'
import { SKILL } from '../skills/ids.ts'
import { parseSave, serializeSave } from '../save/serialize.ts'
import { shapeProblem } from '../save/validate.ts'
import { applyAutoSell } from './auto-sell.ts'

const data = loadTestData()
const JELLOPY = 909
const PORING_CARD = 4001
const KNIFE = 1201

function refusal(state: ReturnType<typeof debugGame>, rules: unknown[]) {
  return applyCommand(state, data, { kind: 'setAutoSellRules', rules: rules as never }).error
}

describe('setAutoSellRules', () => {
  const game = debugGame()

  it('starts with no rule', () => {
    expect(game.account.autoSellRules).toEqual([])
  })

  it('stores the rules', () => {
    const next = play(game, data, { kind: 'setAutoSellRules', rules: [{ itemId: JELLOPY, keep: 100 }] })
    expect(next.account.autoSellRules).toEqual([{ itemId: JELLOPY, keep: 100 }])
    expect(game.account.autoSellRules).toEqual([])
  })

  it('refuses a card and equipment with notSellableByRule', () => {
    for (const itemId of [PORING_CARD, KNIFE]) {
      expect(refusal(game, [{ itemId, keep: 0 }])).toMatchObject({ kind: 'rule', rule: 'notSellableByRule' })
    }
  })

  it('refuses an unknown item, and an item NPCs do not buy', () => {
    expect(refusal(game, [{ itemId: 99999999, keep: 0 }])?.kind).toBe('unknownItem')
    const unsellable = [...Array(30000).keys()].map((n) => data.item(n)).find((item) => item !== undefined && item.type === 'Etc' && !item.trade.canSell)
    expect(unsellable).toBeDefined()
    expect(refusal(game, [{ itemId: unsellable?.id, keep: 0 }])).toMatchObject({ rule: 'cannotSell' })
  })

  it('refuses bad numbers, duplicates and too many rules', () => {
    expect(refusal(game, [{ itemId: JELLOPY, keep: -1 }])?.kind).toBe('invalidInput')
    expect(refusal(game, [{ itemId: JELLOPY, keep: 1.5 }])?.kind).toBe('invalidInput')
    expect(refusal(game, [{ itemId: 1.5, keep: 1 }])?.kind).toBe('invalidInput')
    expect(refusal(game, [{ itemId: JELLOPY }])?.kind).toBe('invalidInput')
    expect(refusal(game, [{ itemId: JELLOPY, keep: 0 }, { itemId: JELLOPY, keep: 5 }])?.kind).toBe('invalidInput')
    expect(refusal(game, 'no' as never)?.kind).toBe('invalidInput')
    const many = Array.from({ length: 201 }, (_, n) => ({ itemId: 910 + n, keep: 0 }))
    expect(refusal(game, many)?.kind).toBe('invalidInput')
  })
})

describe('applyAutoSell', () => {
  const ruled = play(debugGame(), data, { kind: 'setAutoSellRules', rules: [{ itemId: JELLOPY, keep: 100 }] })
  const stored = play(ruled, data, { kind: 'debugGiveItem', itemId: JELLOPY, amount: 150 })

  it('sells everything above keep at the sell command price when one drops in', () => {
    const draft = openDraft(stored)
    storeItem(draft, data, JELLOPY, 1)
    const event = applyAutoSell(draft, data, JELLOPY, 5)
    expect(event).toEqual({ kind: 'autoSold', atMs: 5, itemId: JELLOPY, amount: 51, zeny: 51 * 3 })
    expect(draft.state.account.storage.stacks[JELLOPY]).toBe(100)
    expect(draft.state.account.zeny).toBe(stored.account.zeny + 51 * 3)
    expect(stored.account.storage.stacks[JELLOPY]).toBe(150)
  })

  it('pays what the sell command pays', () => {
    const draft = openDraft(stored)
    storeItem(draft, data, JELLOPY, 1)
    applyAutoSell(draft, data, JELLOPY, 0)
    const manual = play(stored, data, { kind: 'debugGiveItem', itemId: JELLOPY, amount: 1 }, { kind: 'sell', itemId: JELLOPY, amount: 51 })
    expect(draft.state.account.zeny).toBe(manual.account.zeny)
  })

  it('pays what the sell command pays with an Overcharge level 10 character in the account', () => {
    const RED_POTION = 501
    expect(data.item(RED_POTION)?.sell).toBeGreaterThan(10)
    const ruledPotion = play(debugGame(), data, { kind: 'setAutoSellRules', rules: [{ itemId: RED_POTION, keep: 10 }] }, { kind: 'debugGiveItem', itemId: RED_POTION, amount: 14 })
    const { state: made } = addCharacter(ruledPotion, data, KNIGHT)
    const base = withCharacter(made, { skills: { ...made.characters.c1?.skills, [SKILL.MC_OVERCHARGE]: 10 } })
    const draft = openDraft(base)
    storeItem(draft, data, RED_POTION, 1)
    const event = applyAutoSell(draft, data, RED_POTION, 0)
    const manual = play(base, data, { kind: 'debugGiveItem', itemId: RED_POTION, amount: 1 }, { kind: 'sell', itemId: RED_POTION, amount: 5 })
    expect(event?.amount).toBe(5)
    expect(draft.state.account.zeny).toBe(manual.account.zeny)
    expect(event?.zeny).toBe(manual.account.zeny - base.account.zeny)
    const plain = play(ruledPotion, data, { kind: 'debugGiveItem', itemId: RED_POTION, amount: 1 }, { kind: 'sell', itemId: RED_POTION, amount: 5 })
    expect(manual.account.zeny - base.account.zeny).toBeGreaterThan(plain.account.zeny - ruledPotion.account.zeny)
  })

  it('does nothing at or below keep, or for an item without a rule', () => {
    const draft = openDraft(play(ruled, data, { kind: 'debugGiveItem', itemId: JELLOPY, amount: 100 }))
    expect(applyAutoSell(draft, data, JELLOPY, 0)).toBeNull()
    expect(applyAutoSell(draft, data, 501, 0)).toBeNull()
  })

  it('never sells a card, a piece, a pet egg or a pet armour, even from a hand-made rule list', () => {
    const firstOf = (type: string) => [...Array(30000).keys()].map((n) => data.item(n)).find((item) => item !== undefined && item.type === type)
    const egg = firstOf('PetEgg')
    const petArmor = firstOf('PetArmor')
    expect(egg).toBeDefined()
    expect(petArmor).toBeDefined()
    const plain = [PORING_CARD, egg?.id ?? 0, petArmor?.id ?? 0]
    const base = play(
      debugGame(),
      data,
      { kind: 'debugGiveItem', itemId: PORING_CARD, amount: 3 },
      { kind: 'debugGiveItem', itemId: KNIFE },
      { kind: 'debugGiveItem', itemId: plain[1] as number, amount: 2 },
      { kind: 'debugGiveItem', itemId: plain[2] as number, amount: 2 }
    )
    const bad = { ...base, account: { ...base.account, autoSellRules: [...plain, KNIFE].map((itemId) => ({ itemId, keep: 0 })) } }
    const draft = openDraft(bad)
    const zeny = draft.state.account.zeny
    // a Knife drops while its rule is present
    storeItem(draft, data, KNIFE, 1)
    for (const itemId of [...plain, KNIFE]) expect(applyAutoSell(draft, data, itemId, 0)).toBeNull()
    expect(draft.state.account.zeny).toBe(zeny)
    expect(draft.state.account.storage.stacks[PORING_CARD]).toBe(3)
    for (const itemId of plain.slice(1)) expect(draft.state.account.storage.stacks[itemId]).toBe(2)
    expect(Object.values(draft.state.account.storage.pieces).some((piece) => piece.itemId === KNIFE)).toBe(true)
  })

  it('treats a rule with a bad keep as no rule and pays nothing (hand-edited save, validation bypassed)', () => {
    for (const keep of [-1000, -1, 1.5, NaN, Infinity, 2e9]) {
      const state = play(debugGame(), data, { kind: 'debugGiveItem', itemId: JELLOPY, amount: 5 })
      const bad = { ...state, account: { ...state.account, autoSellRules: [{ itemId: JELLOPY, keep }] } }
      const draft = openDraft(bad)
      expect(applyAutoSell(draft, data, JELLOPY, 0), `keep ${keep}`).toBeNull()
      expect(draft.state.account.zeny).toBe(state.account.zeny)
      expect(draft.state.account.storage.stacks[JELLOPY]).toBe(5)
    }
  })
  it('sells the Jellopy of real fights as it drops, keeps the drop events, and leaves pieces alone', () => {
    const { state: made } = addCharacter(debugGame(), data, KNIGHT)
    const start = play(farmAt(made, data, 'prt_fild08'), data, { kind: 'setAutoSellRules', rules: [{ itemId: JELLOPY, keep: 0 }] })
    const { state, events } = advance(start, data, 3_600_000)
    const dropped = events.filter((e) => e.kind === 'drop' && e.itemId === JELLOPY).length
    const sold = events.flatMap((e) => (e.kind === 'autoSold' ? [e] : []))
    expect(dropped).toBeGreaterThan(0)
    expect(sold).toHaveLength(dropped)
    expect(state.account.storage.stacks[JELLOPY]).toBeUndefined()
    expect(state.account.zeny - start.account.zeny).toBe(sold.reduce((sum, e) => sum + e.zeny, 0))
    expect(sold.every((e) => e.itemId === JELLOPY && e.amount === 1 && e.zeny === 3)).toBe(true)
    expect(events.some((e) => e.kind === 'drop' && e.pieceId !== null)).toBe(true)
  })
})

describe('a hand-edited save with bad auto-sell rules', () => {
  const base = debugGame()
  const withRules = (rules: unknown) => ({ ...base, account: { ...base.account, autoSellRules: rules } })
  const problem = (rules: unknown) => shapeProblem(withRules(rules))

  it('accepts a good list', () => {
    expect(problem([{ itemId: JELLOPY, keep: 0 }, { itemId: 510, keep: 1_000_000_000 }])).toBeNull()
  })

  it('is refused for a negative, fractional, NaN or huge keep', () => {
    for (const keep of [-1000, -1, 1.5, 1_000_000_001, Infinity]) {
      expect(problem([{ itemId: JELLOPY, keep }]), `keep ${keep}`).not.toBeNull()
    }
    // NaN and Infinity become null in JSON; both ways the save is refused
    const parsed = parseSave(serializeSave(withRules([{ itemId: JELLOPY, keep: NaN }]) as never))
    expect('error' in parsed && parsed.error).toBe('invalid')
    expect(problem([{ itemId: JELLOPY, keep: NaN }])).not.toBeNull()
  })

  it('is refused for a bad item id, a duplicate item and 201 rules', () => {
    for (const itemId of [0, -5, 1.5, NaN]) expect(problem([{ itemId, keep: 0 }]), `itemId ${itemId}`).not.toBeNull()
    expect(problem([{ itemId: JELLOPY, keep: 0 }, { itemId: JELLOPY, keep: 3 }])).toContain('twice')
    expect(problem(Array.from({ length: 201 }, (_, n) => ({ itemId: 910 + n, keep: 0 })))).not.toBeNull()
    expect(problem(Array.from({ length: 200 }, (_, n) => ({ itemId: 910 + n, keep: 0 })))).toBeNull()
  })

  it('parseSave reports invalid for a negative keep', () => {
    const parsed = parseSave(serializeSave(withRules([{ itemId: JELLOPY, keep: -1000 }]) as never))
    expect(parsed).toMatchObject({ error: 'invalid' })
  })
})
