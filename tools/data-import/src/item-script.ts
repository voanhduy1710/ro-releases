import {
  BONUS_SHAPES,
  type ActionEffect,
  type Amount,
  type BonusEffect,
  type Comparison,
  type Condition,
  type Effect
} from '@ro-idle/game-data'
import { BONUS_RULES } from './bonus-rules.ts'
import { parseScript, ScriptSyntaxError, type Expr, type Statement } from './script-parser.ts'
import {
  attackTrigger,
  constantInt,
  equipSlotOf,
  fieldValue,
  itemGroupOf,
  itemIdOf,
  jobOf,
  mobIdOf,
  skillIdOf,
  statOf,
  statusOf,
  Untranslatable,
  weaponTypeOf,
  type ScriptContext
} from './script-values.ts'

export type Translation = {
  effects: Effect[]
  /** Statements that have no typed equivalent, as written in the script. */
  untranslated: string[]
  /** Statements that were understood but do nothing in this game, with the reason. The item stays fully translated. */
  ignored: IgnoredStatement[]
}

export type IgnoredStatement = { statement: string; reason: string }

type EffectBody = BonusEffect | ActionEffect

/** Script variables seen so far; null marks one whose value could not be translated. */
type Variables = Map<string, Amount | null>

/** Statements that only play an animation or sound; they translate to nothing. */
const COSMETIC = new Set(['specialeffect', 'specialeffect2', 'skilleffect', 'showscript', 'setfont', 'soundeffect'])

/** Bonuses whose script command exists but is ignored by the Pre-Renewal rules this game follows. */
const NO_EFFECT_PRE_RENEWAL = new Set(['batkrate'])

const COMPARISONS: Record<string, Comparison> = { '==': 'eq', '!=': 'ne', '<': 'lt', '<=': 'le', '>': 'gt', '>=': 'ge' }
const ARITHMETIC = { '+': 'add', '-': 'sub', '*': 'mul', '/': 'div', '%': 'mod' } as const

const fail = (why: string): never => {
  throw new Untranslatable(why)
}

/**
 * Translates an item, card or combo script into effect records. Statements it does not understand are returned
 * in `untranslated`; the rest of the script is still translated.
 */
export function translateScript(script: string, ctx: ScriptContext): Translation {
  let statements: Statement[]
  try {
    statements = parseScript(script)
  } catch (error) {
    if (error instanceof ScriptSyntaxError) return { effects: [], untranslated: [script.trim().replace(/\s+/g, ' ')], ignored: [] }
    throw error
  }
  const result: Translation = { effects: [], untranslated: [], ignored: [] }
  new Translator(ctx, result).run(statements, [], new Map())
  return result
}

class Translator {
  /** Script variables that hold the weapon type worn in the right hand. */
  private readonly weaponVars = new Set<string>()
  /** Text of the statement being translated, for the notes about what was ignored. */
  private current = ''

  constructor(
    private readonly ctx: ScriptContext,
    private readonly result: Translation
  ) {}

  run(statements: Statement[], conditions: Condition[], vars: Variables): void {
    for (const statement of statements) {
      this.current = statement.text
      try {
        this.statement(statement, conditions, vars)
      } catch (error) {
        if (!(error instanceof Untranslatable)) throw error
        this.result.untranslated.push(statement.text)
      }
    }
  }

  private statement(s: Statement, conditions: Condition[], vars: Variables): void {
    if (s.type === 'assign') {
      this.assign(s.name, s.value, conditions, vars)
    } else if (s.type === 'if') {
      const test = this.condition(s.test, vars)
      this.run(s.then, [...conditions, test], vars)
      this.run(s.otherwise, [...conditions, { kind: 'not', of: test }], vars)
    } else if (!COSMETIC.has(s.name)) {
      const when = allOf(conditions)
      for (const body of this.command(s.name, s.args, vars)) {
        this.result.effects.push(when === null ? body : { ...body, when })
      }
    }
  }

  private assign(name: string, value: Expr, conditions: Condition[], vars: Variables): void {
    const key = name.toLowerCase()
    if (isRightHandWeaponView(value)) {
      // `.@type = getiteminfo(getequipid(EQI_HAND_R), ITEMINFO_VIEW)` is only ever compared with weapon types.
      this.weaponVars.add(key)
      vars.set(key, null)
      return
    }
    this.weaponVars.delete(key)
    let amount: Amount | null
    try {
      amount = this.amount(value, vars)
      // A stored random number would have to be the same number everywhere it is read; effects cannot say that.
      if (containsRandom(amount)) amount = null
    } catch (error) {
      if (!(error instanceof Untranslatable)) throw error
      amount = null
    }
    const when = allOf(conditions)
    if (amount !== null && when !== null) {
      // Assigned only on some paths: elsewhere the variable keeps its earlier value (0 when never set).
      const earlier = vars.get(key)
      amount = earlier === null ? null : { kind: 'choose', when, then: amount, otherwise: earlier ?? 0 }
    }
    vars.set(key, amount)
    if (amount === null) fail('value cannot be translated')
  }

  // ---- expressions ----

  private amount(e: Expr, vars: Variables): Amount {
    switch (e.type) {
      case 'number':
        return e.value
      case 'string':
        return fail('text where a number is expected')
      case 'name':
        return this.named(e.name, vars)
      case 'unary':
        if (e.op === '!') return truthValue(this.condition(e, vars))
        if (e.op !== '-') return fail(`operator ${e.op}`)
        return calc('sub', 0, this.amount(e.operand, vars))
      case 'binary': {
        const op = ARITHMETIC[e.op as keyof typeof ARITHMETIC]
        if (op !== undefined) return calc(op, this.amount(e.left, vars), this.amount(e.right, vars))
        // A comparison used as a number counts as 1 when true and 0 when false.
        if (e.op in COMPARISONS || e.op === '&&' || e.op === '||') return truthValue(this.condition(e, vars))
        return fail(`operator ${e.op}`)
      }
      case 'ternary':
        return {
          kind: 'choose',
          when: this.condition(e.test, vars),
          then: this.amount(e.then, vars),
          otherwise: this.amount(e.otherwise, vars)
        }
      case 'call':
        return this.call(e.name, e.args, vars)
    }
  }

  private named(name: string, vars: Variables): Amount {
    const key = name.toLowerCase()
    if (vars.has(key)) return vars.get(key) ?? fail(`variable ${name} has no translated value`)
    if (key === 'baselevel') return { kind: 'baseLevel' }
    if (key === 'joblevel') return { kind: 'jobLevel' }
    return constantInt({ type: 'name', name })
  }

  private call(name: string, args: Expr[], vars: Variables): Amount {
    const arg = (i: number): Expr => args[i] ?? fail(`${name}: missing argument`)
    switch (name) {
      case 'getrefine':
        return { kind: 'refine' }
      case 'getequiprefinerycnt':
        return { kind: 'refine', slot: equipSlotOf(arg(0)) }
      case 'readparam':
        return { kind: 'baseStat', stat: statOf(arg(0)) }
      case 'getskilllv':
        return { kind: 'skillLevel', skillId: skillIdOf(arg(0), this.ctx) }
      case 'getpetinfo': {
        const what = arg(0)
        if (what.type !== 'name' || what.name.toLowerCase() !== 'petinfo_intimate') return fail('pet information other than intimacy')
        return { kind: 'petIntimacy' }
      }
      case 'rand': {
        // rand(n) is 0 to n-1; rand(a,b) is a to b.
        const first = this.amount(arg(0), vars)
        if (args.length === 1) return { kind: 'random', min: 0, max: calc('sub', first, 1) }
        return { kind: 'random', min: first, max: this.amount(arg(1), vars) }
      }
      case 'max':
      case 'min':
      case 'pow':
        return calc(name, this.amount(arg(0), vars), this.amount(arg(1), vars))
      default:
        return fail(`function ${name}`)
    }
  }

  private condition(e: Expr, vars: Variables): Condition {
    if (e.type === 'unary' && e.op === '!') return { kind: 'not', of: this.condition(e.operand, vars) }
    if (e.type === 'binary' && (e.op === '&&' || e.op === '||')) {
      const kind = e.op === '&&' ? 'all' : 'any'
      const parts = [this.condition(e.left, vars), this.condition(e.right, vars)]
      return mergeJobs({ kind, of: parts.flatMap((p) => (p.kind === kind ? p.of : [p])) })
    }
    if (e.type === 'binary' && (e.op === '==' || e.op === '!=')) {
      const special = this.jobTest(e.left, e.right) ?? this.weaponTest(e.left, e.right)
      if (special !== null) return e.op === '==' ? special : { kind: 'not', of: special }
    }
    if (e.type === 'binary') {
      const op = COMPARISONS[e.op]
      if (op !== undefined) return { kind: 'compare', left: this.amount(e.left, vars), op, right: this.amount(e.right, vars) }
    }
    if (e.type === 'call' && e.name === 'isequipped') {
      return { kind: 'wearing', itemIds: e.args.map((a) => itemIdOf(a, this.ctx)) }
    }
    // Anything else is a number used as a truth value.
    return { kind: 'compare', left: this.amount(e, vars), op: 'ne', right: 0 }
  }

  /** `Class == Job_X`, `BaseJob == Job_X`, `BaseClass == Job_X`. */
  private jobTest(left: Expr, right: Expr): Condition | null {
    if (left.type !== 'name') return null
    const match = ({ class: 'exact', basejob: 'base', baseclass: 'first' } as const)[left.name.toLowerCase()]
    if (match === undefined) return null
    return { kind: 'job', match, jobs: [jobOf(right)] }
  }

  /** `getiteminfo(getequipid(EQI_HAND_R), ITEMINFO_VIEW) == W_BOW`. */
  private weaponTest(left: Expr, right: Expr): Condition | null {
    const isVariable = left.type === 'name' && this.weaponVars.has(left.name.toLowerCase())
    if (!isVariable && !isRightHandWeaponView(left)) return null
    return { kind: 'weaponType', types: [weaponTypeOf(right)] }
  }

  // ---- commands ----

  private command(name: string, args: Expr[], vars: Variables): EffectBody[] {
    const arg = (i: number): Expr => args[i] ?? fail(`${name}: missing argument`)
    const amount = (i: number, fallback?: number): Amount => {
      const e = args[i]
      if (e === undefined) return fallback ?? fail(`${name}: missing argument`)
      return this.amount(e, vars)
    }
    const statusValues = (count: number): EffectBody => ({
      kind: 'startStatus',
      status: statusOf(arg(0), 'SC_', this.ctx),
      durationMs: amount(1),
      values: Array.from({ length: count }, (_, i) => amount(2 + i)),
      chance: amount(2 + count, 10000)
    })

    switch (name) {
      case 'bonus':
      case 'bonus2':
      case 'bonus3':
      case 'bonus4':
      case 'bonus5':
        return this.bonus(args, vars)
      case 'skill':
        return [{ kind: 'grantSkill', skillId: skillIdOf(arg(0), this.ctx), level: amount(1) }]
      case 'autobonus':
      case 'autobonus2':
      case 'autobonus3':
        return [this.timedBonus(name, args, vars)]
      case 'itemheal':
        return [{ kind: 'itemHeal', hp: amount(0), sp: amount(1) }]
      case 'percentheal':
        return [{ kind: 'percentHeal', hp: amount(0), sp: amount(1) }]
      case 'heal':
        return [{ kind: 'heal', hp: amount(0), sp: amount(1) }]
      case 'sc_start':
        return [statusValues(1)]
      case 'sc_start2':
        return [statusValues(2)]
      case 'sc_start4':
        return [statusValues(4)]
      case 'sc_end':
        return [{ kind: 'endStatus', status: statusOf(arg(0), 'SC_', this.ctx) }]
      case 'itemskill':
        return [{ kind: 'castSkill', skillId: skillIdOf(arg(0), this.ctx), level: amount(1) }]
      case 'unitskilluseid':
        // Only the form that makes the user cast on themselves: unitskilluseid getcharid(3),"SKILL",level;
        if (arg(0).type !== 'call' || (arg(0) as { name: string }).name !== 'getcharid') return fail('cast by another unit')
        return [{ kind: 'castSkill', skillId: skillIdOf(arg(1), this.ctx), level: amount(2) }]
      case 'getitem':
        return [{ kind: 'giveItem', itemId: itemIdOf(arg(0), this.ctx), amount: amount(1) }]
      case 'rentitem':
        return [{ kind: 'giveItem', itemId: itemIdOf(arg(0), this.ctx), amount: 1, rentalSeconds: amount(1) }]
      case 'getgroupitem':
        // The optional second argument only says whether the items arrive identified; it does not change the roll.
        return [{ kind: 'openGroup', group: itemGroupOf(arg(0)) }]
      case 'pet':
        // Newer scripts leave the monster out; the pet database says which monster the item catches.
        return [args.length === 0 ? { kind: 'tamePet' } : { kind: 'tamePet', mobId: mobIdOf(arg(0), this.ctx) }]
      case 'mercenary_create':
        return [{ kind: 'hireMercenary', mercenaryId: constantInt(arg(0)), durationMs: amount(1) }]
      default:
        return fail(`command ${name}`)
    }
  }

  /** One bonus record; an empty list for a bonus that does nothing in this version of the game. */
  private bonus(args: Expr[], vars: Variables): BonusEffect[] {
    const [head, ...rest] = args
    if (head?.type !== 'name') return fail('bonus without a name')
    const name = head.name.toLowerCase()
    // Pre-Renewal ignores these (pc.cpp:4037-4044 compiles the bonus only under RENEWAL).
    if (NO_EFFECT_PRE_RENEWAL.has(name)) {
      this.ignore(`${head.name} does nothing on a Pre-Renewal server, pc.cpp:4037-4044`)
      return []
    }
    // Bonuses that take no value are sometimes written with a dummy one: bonus bUnbreakableHelm,0;
    const rule = BONUS_RULES[`${name}/${rest.length}`] ?? (rest.length === 1 ? BONUS_RULES[`${name}/0`] : undefined)
    if (rule === undefined) return fail(`bonus ${head.name} with ${rest.length} arguments`)

    const shape: Record<string, string> = BONUS_SHAPES[rule.kind]
    // A bonus against a monster that is not in the database (a Renewal-only monster) can never apply.
    const mobArg = rule.args.findIndex((spec) => shape[spec.split('*')[0] ?? '']?.replace('?', '') === 'mobId')
    const mob = mobArg < 0 ? undefined : rest[mobArg]
    if (mob?.type === 'number' && this.ctx.mobs.id(mob.value) === null) {
      this.ignore(`monster ${mob.value} is not in the Pre-Renewal monster database`)
      return []
    }
    const record: Record<string, unknown> = { kind: rule.kind, ...rule.fixed }
    rule.args.forEach((spec, i) => {
      const [field = '', scale] = spec.split('*')
      const kind = (shape[field] ?? fail(`rule for ${head.name} names unknown field ${field}`)).replace('?', '')
      const value = fieldValue(kind, rest[i]!, this.ctx, (e) => this.amount(e, vars))
      record[field] = scale === undefined ? value : calc('mul', value as Amount, Number(scale))
    })
    return [record as BonusEffect]
  }

  private ignore(reason: string): void {
    this.result.ignored.push({ statement: this.current, reason })
  }

  /** autobonus "<script>",rate,duration[,flags[,"<other script>"]] and its when-hit / on-skill variants. */
  private timedBonus(name: string, args: Expr[], vars: Variables): ActionEffect {
    const [script, rate, duration, extra] = args
    if (script?.type !== 'string' || rate === undefined || duration === undefined) return fail(`${name}: bad arguments`)
    const inner = translateScript(script.value, this.ctx)
    if (inner.untranslated.length > 0) return fail(`${name}: inner script not translated`)
    for (const note of inner.ignored) this.ignore(note.reason)

    const base = {
      kind: 'timedBonus' as const,
      // The script counts the rate in tenths of a percent.
      chance: calc('mul', this.amount(rate, vars), 10),
      durationMs: this.amount(duration, vars),
      effects: inner.effects
    }
    if (name === 'autobonus3') {
      if (extra === undefined) return fail(`${name}: missing skill`)
      return { ...base, on: 'skill', skillId: skillIdOf(extra, this.ctx) }
    }
    const trigger = attackTrigger(extra === undefined ? 0 : constantInt(extra))
    return { ...base, on: name === 'autobonus' ? 'attack' : 'hit', trigger }
  }
}

/** `getiteminfo(getequipid(EQI_HAND_R), ITEMINFO_VIEW)`: the weapon type in the right hand. */
function isRightHandWeaponView(e: Expr): boolean {
  if (e.type !== 'call' || e.name !== 'getiteminfo') return false
  const [item, info] = e.args
  const isRightHand =
    item?.type === 'call' && item.name === 'getequipid' && item.args[0] !== undefined && equipSlotOf(item.args[0]) === 'rightHand'
  return isRightHand && info?.type === 'name' && info.name.toLowerCase() === 'iteminfo_view'
}

/** Arithmetic on two amounts, worked out now when both are plain numbers. */
function calc(op: CalcOp, left: Amount, right: Amount): Amount {
  if (typeof left !== 'number' || typeof right !== 'number') {
    // number (op) choice-between-numbers folds into a choice between two numbers: 3 + 7 * (level == 10) is 10 or 3.
    if (typeof left === 'number' && isChoice(right)) {
      return { ...right, then: calc(op, left, right.then), otherwise: calc(op, left, right.otherwise) }
    }
    if (typeof right === 'number' && isChoice(left)) {
      return { ...left, then: calc(op, left.then, right), otherwise: calc(op, left.otherwise, right) }
    }
    return { kind: 'calc', op, left, right }
  }
  switch (op) {
    case 'add':
      return left + right
    case 'sub':
      return left - right
    case 'mul':
      return left * right
    case 'div':
      return right === 0 ? fail('division by zero') : Math.trunc(left / right)
    case 'mod':
      return right === 0 ? fail('division by zero') : left % right
    case 'min':
      return Math.min(left, right)
    case 'max':
      return Math.max(left, right)
    case 'pow':
      return left ** right
  }
}

type CalcOp = Extract<Amount, { kind: 'calc' }>['op']
type Choice = Extract<Amount, { kind: 'choose' }>

function isChoice(amount: Amount): amount is Choice & { then: number; otherwise: number } {
  return typeof amount !== 'number' && amount.kind === 'choose' && typeof amount.then === 'number' && typeof amount.otherwise === 'number'
}

const truthValue = (when: Condition): Amount => ({ kind: 'choose', when, then: 1, otherwise: 0 })

function containsRandom(amount: Amount): boolean {
  if (typeof amount === 'number') return false
  if (amount.kind === 'random') return true
  if (amount.kind === 'calc') return containsRandom(amount.left) || containsRandom(amount.right)
  if (amount.kind === 'choose') return containsRandom(amount.then) || containsRandom(amount.otherwise)
  return false
}

function allOf(conditions: Condition[]): Condition | null {
  if (conditions.length === 0) return null
  return conditions.length === 1 ? conditions[0]! : { kind: 'all', of: conditions }
}

/** "job is A or job is B" reads better as one job test with two names. */
function mergeJobs(condition: Condition & { kind: 'all' | 'any' }): Condition {
  if (condition.kind !== 'any') return condition
  const first = condition.of[0]
  if (first?.kind !== 'job') return condition
  const jobs: string[] = []
  for (const part of condition.of) {
    if (part.kind !== 'job' || part.match !== first.match) return condition
    jobs.push(...part.jobs)
  }
  return { kind: 'job', match: first.match, jobs }
}
