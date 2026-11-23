import type { Amount } from '@ro-idle/game-data'
import type { Rng } from '../rng.ts'
import { evalCondition } from './conditions.ts'
import { pieceIn } from './worn.ts'
import type { EffectContext } from './worn.ts'

/** Works out an amount of an effect for the character in `ctx`. Only a `random` amount uses `rng`. */
export function evalAmount(amount: Amount, ctx: EffectContext, rng: Rng): number {
  if (typeof amount === 'number') return amount
  switch (amount.kind) {
    case 'refine':
      return amount.slot === undefined ? ctx.refine : (pieceIn(ctx.worn, amount.slot)?.piece.refine ?? 0)
    case 'baseLevel':
      return ctx.character.baseLevel
    case 'jobLevel':
      return ctx.character.jobLevel
    case 'baseStat':
      return ctx.character.stats[amount.stat]
    case 'skillLevel':
      return ctx.character.skills[amount.skillId] ?? 0
    case 'petIntimacy':
      // Contract A9: the intimacy of the character's pet (`collectBonuses` puts it in); 0 with no pet out.
      return ctx.petIntimacy ?? 0
    case 'random': {
      const min = evalAmount(amount.min, ctx, rng)
      const max = evalAmount(amount.max, ctx, rng)
      return max <= min ? min : rng.int(min, max)
    }
    case 'calc':
      return calc(amount.op, evalAmount(amount.left, ctx, rng), evalAmount(amount.right, ctx, rng))
    case 'choose':
      return evalAmount(evalCondition(amount.when, ctx, rng) ? amount.then : amount.otherwise, ctx, rng)
  }
}

type CalcOp = Extract<Amount, { kind: 'calc' }>['op']

/** Integer maths as the item scripts do it: division and remainder drop the fraction toward zero. */
function calc(op: CalcOp, left: number, right: number): number {
  switch (op) {
    case 'add':
      return left + right
    case 'sub':
      return left - right
    case 'mul':
      return left * right
    case 'div':
      // The script engine reports dividing by zero and carries on with 0.
      return right === 0 ? 0 : Math.trunc(left / right)
    case 'mod':
      return right === 0 ? 0 : left % right
    case 'min':
      return Math.min(left, right)
    case 'max':
      return Math.max(left, right)
    case 'pow':
      return Math.trunc(Math.pow(left, right))
  }
}
