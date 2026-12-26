import type { Amount, Comparison, Condition } from '@ro-idle/game-data'
import type { Rng } from '../rng.ts'
import { pieceIn, wearsAll } from './worn.ts'
import type { EffectContext } from './worn.ts'

/** Amounts and conditions recurse into each other, so their interpreter lives in one module. */
export function evalCondition(condition: Condition, ctx: EffectContext, rng: Rng): boolean {
  switch (condition.kind) {
    case 'compare':
      return compare(evalAmount(condition.left, ctx, rng), condition.op, evalAmount(condition.right, ctx, rng))
    case 'job': {
      const job = ctx.data.job(ctx.character.job)
      if (job === undefined) return false
      const name = condition.match === 'exact' ? job.name : condition.match === 'base' ? job.baseJob : job.firstJob
      return condition.jobs.includes(name)
    }
    case 'weaponType': {
      const weaponType = pieceIn(ctx.worn, 'rightHand')?.item.weaponType
      return weaponType !== undefined && weaponType !== null && condition.types.includes(weaponType)
    }
    case 'wearing': return wearsAll(ctx.worn, condition.itemIds)
    case 'all': return condition.of.every((part) => evalCondition(part, ctx, rng))
    case 'any': return condition.of.some((part) => evalCondition(part, ctx, rng))
    case 'not': return !evalCondition(condition.of, ctx, rng)
  }
}

/** Compares two worked-out amounts. */
export function compare(left: number, op: Comparison, right: number): boolean {
  switch (op) {
    case 'eq': return left === right
    case 'ne': return left !== right
    case 'lt': return left < right
    case 'le': return left <= right
    case 'gt': return left > right
    case 'ge': return left >= right
  }
}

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
