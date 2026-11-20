import type { Comparison, Condition } from '@ro-idle/game-data'
import type { Rng } from '../rng.ts'
import { evalAmount } from './amounts.ts'
import { pieceIn, wearsAll } from './worn.ts'
import type { EffectContext } from './worn.ts'

/**
 * Tells whether a condition of an effect holds for the character in `ctx`. `rng` is only used when the condition
 * compares a `random` amount.
 */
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
      // The scripts look at what the right hand holds; with nothing there no weapon type matches.
      const weaponType = pieceIn(ctx.worn, 'rightHand')?.item.weaponType
      return weaponType !== undefined && weaponType !== null && condition.types.includes(weaponType)
    }
    case 'wearing':
      return wearsAll(ctx.worn, condition.itemIds)
    case 'all':
      return condition.of.every((part) => evalCondition(part, ctx, rng))
    case 'any':
      return condition.of.some((part) => evalCondition(part, ctx, rng))
    case 'not':
      return !evalCondition(condition.of, ctx, rng)
  }
}

function compare(left: number, op: Comparison, right: number): boolean {
  switch (op) {
    case 'eq':
      return left === right
    case 'ne':
      return left !== right
    case 'lt':
      return left < right
    case 'le':
      return left <= right
    case 'gt':
      return left > right
    case 'ge':
      return left >= right
  }
}
