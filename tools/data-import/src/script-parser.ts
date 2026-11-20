/**
 * Parser for the part of rAthena's script language that item scripts use: commands with arguments, `if` / `else`,
 * blocks, variable assignments and C-like expressions. It only builds a tree; `item-script.ts` gives it meaning.
 */

export type Expr =
  | { type: 'number'; value: number }
  | { type: 'string'; value: string }
  /** A constant, variable or character parameter such as `RC_Angel`, `.@r` or `BaseLevel`. */
  | { type: 'name'; name: string }
  | { type: 'call'; name: string; args: Expr[] }
  | { type: 'unary'; op: '-' | '!' | '~'; operand: Expr }
  | { type: 'binary'; op: string; left: Expr; right: Expr }
  | { type: 'ternary'; test: Expr; then: Expr; otherwise: Expr }

export type Statement = { text: string } & (
  | { type: 'command'; name: string; args: Expr[] }
  | { type: 'assign'; name: string; value: Expr }
  | { type: 'if'; test: Expr; then: Statement[]; otherwise: Statement[] }
)

export class ScriptSyntaxError extends Error {}

type Token = { kind: 'number' | 'string' | 'name' | 'symbol' | 'end'; text: string; start: number; end: number }

const SYMBOLS = ['<<', '>>', '<=', '>=', '==', '!=', '&&', '||', '+=', '-=', '*=', '/=', '++', '--']

function tokenize(source: string): Token[] {
  const tokens: Token[] = []
  let i = 0
  while (i < source.length) {
    const ch = source[i]!
    if (/\s/.test(ch)) {
      i++
    } else if (source.startsWith('//', i)) {
      const end = source.indexOf('\n', i)
      i = end === -1 ? source.length : end
    } else if (source.startsWith('/*', i)) {
      const end = source.indexOf('*/', i)
      i = end === -1 ? source.length : end + 2
    } else if (ch === '"') {
      let j = i + 1
      let value = ''
      while (j < source.length && source[j] !== '"') {
        if (source[j] === '\\') j++
        value += source[j] ?? ''
        j++
      }
      if (j >= source.length) throw new ScriptSyntaxError('unterminated string')
      tokens.push({ kind: 'string', text: value, start: i, end: j + 1 })
      i = j + 1
    } else if (/[0-9]/.test(ch)) {
      const match = /^(0x[0-9a-fA-F]+|[0-9]+)/.exec(source.slice(i))!
      tokens.push({ kind: 'number', text: match[0], start: i, end: i + match[0].length })
      i += match[0].length
    } else if (/[A-Za-z_.@$#']/.test(ch)) {
      // Variables carry scope prefixes (.@local, @char, $global) and may end in $ for strings.
      const match = /^[.@$#']*[A-Za-z_0-9]+\$?/.exec(source.slice(i))
      if (match === null) throw new ScriptSyntaxError(`unexpected "${ch}"`)
      tokens.push({ kind: 'name', text: match[0], start: i, end: i + match[0].length })
      i += match[0].length
    } else {
      const symbol = SYMBOLS.find((s) => source.startsWith(s, i)) ?? ch
      tokens.push({ kind: 'symbol', text: symbol, start: i, end: i + symbol.length })
      i += symbol.length
    }
  }
  tokens.push({ kind: 'end', text: '', start: source.length, end: source.length })
  return tokens
}

/** Binary operators by binding strength, weakest first. */
const PRECEDENCE: string[][] = [
  ['||'],
  ['&&'],
  ['|'],
  ['^'],
  ['&'],
  ['==', '!='],
  ['<', '<=', '>', '>='],
  ['<<', '>>'],
  ['+', '-'],
  ['*', '/', '%']
]

class Parser {
  private pos = 0
  private readonly tokens: Token[]

  constructor(private readonly source: string) {
    this.tokens = tokenize(source)
  }

  parseScript(): Statement[] {
    const statements: Statement[] = []
    while (this.peek().kind !== 'end') statements.push(...this.statement())
    return statements
  }

  private peek(offset = 0): Token {
    return this.tokens[Math.min(this.pos + offset, this.tokens.length - 1)]!
  }

  private isSymbol(text: string, offset = 0): boolean {
    const t = this.peek(offset)
    return t.kind === 'symbol' && t.text === text
  }

  private take(): Token {
    const t = this.peek()
    this.pos++
    return t
  }

  private expect(text: string): void {
    if (!this.isSymbol(text)) throw new ScriptSyntaxError(`expected "${text}" but found "${this.peek().text}"`)
    this.pos++
  }

  /** Source text from the token at `from` up to the token before the current one. */
  private textSince(from: number): string {
    const first = this.tokens[from]!
    const last = this.tokens[this.pos - 1]!
    return this.source.slice(first.start, last.end).replace(/\s+/g, ' ')
  }

  /** One statement; a block contributes its statements directly, an empty statement nothing. */
  private statement(): Statement[] {
    const start = this.pos
    if (this.isSymbol(';')) {
      this.pos++
      return []
    }
    if (this.isSymbol('{')) {
      this.pos++
      const body: Statement[] = []
      while (!this.isSymbol('}')) {
        if (this.peek().kind === 'end') throw new ScriptSyntaxError('missing "}"')
        body.push(...this.statement())
      }
      this.pos++
      return body
    }

    const head = this.peek()
    if (head.kind !== 'name') throw new ScriptSyntaxError(`unexpected "${head.text}"`)

    if (head.text === 'if') {
      this.pos++
      this.expect('(')
      const test = this.expression()
      this.expect(')')
      const then = this.statement()
      let otherwise: Statement[] = []
      if (this.peek().kind === 'name' && this.peek().text === 'else') {
        this.pos++
        otherwise = this.statement()
      }
      return [{ type: 'if', test, then, otherwise, text: this.textSince(start) }]
    }

    const next = this.peek(1)
    if (next.kind === 'symbol' && ['=', '+=', '-=', '*=', '/='].includes(next.text)) {
      this.pos += 2
      const right = this.expression()
      this.expect(';')
      const value: Expr =
        next.text === '='
          ? right
          : { type: 'binary', op: next.text[0]!, left: { type: 'name', name: head.text }, right }
      return [{ type: 'assign', name: head.text, value, text: this.textSince(start) }]
    }

    this.pos++
    const args = this.commandArguments()
    this.expect(';')
    const name = head.text.toLowerCase()
    const text = this.textSince(start)
    // The old spelling of an assignment: `set .@r, getrefine();`
    if (name === 'set' && args.length === 2 && args[0]!.type === 'name') {
      return [{ type: 'assign', name: args[0]!.name, value: args[1]!, text }]
    }
    return [{ type: 'command', name, args, text }]
  }

  /** Arguments of a command, written either `cmd a,b;` or `cmd(a,b);`. */
  private commandArguments(): Expr[] {
    if (this.isSymbol(';')) return []
    if (this.isSymbol('(')) {
      // `cmd (a+b)*2, c;` also starts with a parenthesis, so the call form is only accepted when it ends the statement.
      const saved = this.pos
      try {
        this.pos++
        const args = this.isSymbol(')') ? [] : this.expressionList()
        this.expect(')')
        if (this.isSymbol(';')) return args
      } catch (error) {
        if (!(error instanceof ScriptSyntaxError)) throw error
      }
      this.pos = saved
    }
    return this.expressionList()
  }

  private expressionList(): Expr[] {
    const list = [this.expression()]
    while (this.isSymbol(',')) {
      this.pos++
      list.push(this.expression())
    }
    return list
  }

  private expression(): Expr {
    const test = this.binary(0)
    if (!this.isSymbol('?')) return test
    this.pos++
    const then = this.expression()
    this.expect(':')
    return { type: 'ternary', test, then, otherwise: this.expression() }
  }

  private binary(level: number): Expr {
    const operators = PRECEDENCE[level]
    if (operators === undefined) return this.unary()
    let left = this.binary(level + 1)
    while (this.peek().kind === 'symbol' && operators.includes(this.peek().text)) {
      const op = this.take().text
      left = { type: 'binary', op, left, right: this.binary(level + 1) }
    }
    return left
  }

  private unary(): Expr {
    const t = this.peek()
    if (t.kind === 'symbol' && (t.text === '-' || t.text === '!' || t.text === '~')) {
      this.pos++
      return { type: 'unary', op: t.text, operand: this.unary() }
    }
    return this.primary()
  }

  private primary(): Expr {
    const t = this.take()
    if (t.kind === 'number') return { type: 'number', value: Number(t.text) }
    if (t.kind === 'string') return { type: 'string', value: t.text }
    if (t.kind === 'symbol' && t.text === '(') {
      const inner = this.expression()
      this.expect(')')
      return inner
    }
    if (t.kind === 'name') {
      if (!this.isSymbol('(')) return { type: 'name', name: t.text }
      this.pos++
      const args = this.isSymbol(')') ? [] : this.expressionList()
      this.expect(')')
      return { type: 'call', name: t.text.toLowerCase(), args }
    }
    throw new ScriptSyntaxError(`unexpected "${t.text}"`)
  }
}

/** Parses a script into statements; throws `ScriptSyntaxError` when the text is not valid script. */
export function parseScript(source: string): Statement[] {
  return new Parser(source).parseScript()
}
