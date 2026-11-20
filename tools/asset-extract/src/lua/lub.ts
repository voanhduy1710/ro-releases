/**
 * Runs the top-level code of a compiled Lua 5.1 file (.lub), far enough to read the tables it builds.
 *
 * The client's lookup tables (monster id → sprite name, item id → icon name) are plain table constructors, so only
 * the instructions a table constructor compiles to are supported. Anything else stops with an error and the caller
 * falls back to another source for the names.
 */

export type LuaTable = Map<LuaValue, LuaValue>
export type LuaValue = null | boolean | number | string | LuaTable | LuaFunction

/** A function defined by the file. It is kept as a value but never called. */
export class LuaFunction {}

interface Prototype {
  code: Uint32Array
  constants: LuaValue[]
  children: Prototype[]
  upvalueCount: number
}

const HEADER = Buffer.from([0x1b, 0x4c, 0x75, 0x61, 0x51, 0x00, 0x01, 0x04, 0x04, 0x04, 0x08, 0x00])
/** Items a SETLIST instruction stores per batch. */
const FIELDS_PER_FLUSH = 50

const enum Op {
  Move = 0,
  LoadK = 1,
  LoadBool = 2,
  LoadNil = 3,
  GetGlobal = 5,
  GetTable = 6,
  SetGlobal = 7,
  SetTable = 9,
  NewTable = 10,
  Return = 30,
  SetList = 34,
  Closure = 36
}

/** Runs one compiled file. Globals it reads and writes live in `globals`, so files can build on each other. */
export function runLub(file: Buffer, globals: Map<string, LuaValue>, decodeString: (raw: Buffer) => string): void {
  if (!file.subarray(0, HEADER.length).equals(HEADER)) {
    throw new Error('not a Lua 5.1 bytecode file with 4-byte integers and 8-byte numbers')
  }
  const reader = new Reader(file, HEADER.length, decodeString)
  execute(reader.prototype(), globals)
}

class Reader {
  constructor(
    private readonly file: Buffer,
    private position: number,
    private readonly decodeString: (raw: Buffer) => string
  ) {}

  private int(): number {
    const value = this.file.readInt32LE(this.position)
    this.position += 4
    return value
  }

  private byte(): number {
    return this.file.readUInt8(this.position++)
  }

  private string(): string | null {
    const size = this.int()
    if (size === 0) return null
    // The stored size includes the closing zero byte.
    const raw = this.file.subarray(this.position, this.position + size - 1)
    this.position += size
    return this.decodeString(raw)
  }

  private constant(): LuaValue {
    const type = this.byte()
    switch (type) {
      case 0:
        return null
      case 1:
        return this.byte() !== 0
      case 3: {
        const value = this.file.readDoubleLE(this.position)
        this.position += 8
        return value
      }
      case 4:
        return this.string()
      default:
        throw new Error(`unknown Lua constant type ${type}`)
    }
  }

  prototype(): Prototype {
    this.string() // source name
    this.position += 8 // first and last line
    const upvalueCount = this.byte()
    this.position += 3 // parameter count, vararg flag, stack size

    const codeSize = this.int()
    const code = new Uint32Array(codeSize)
    for (let index = 0; index < codeSize; index++) {
      code[index] = this.file.readUInt32LE(this.position)
      this.position += 4
    }

    const constants = Array.from({ length: this.int() }, () => this.constant())
    const children = Array.from({ length: this.int() }, () => this.prototype())

    // Debug information: line numbers, local variable names, upvalue names.
    const lineCount = this.int()
    this.position += lineCount * 4
    for (let count = this.int(); count > 0; count--) {
      this.string()
      this.position += 8
    }
    for (let count = this.int(); count > 0; count--) this.string()

    return { code, constants, children, upvalueCount }
  }
}

function execute(main: Prototype, globals: Map<string, LuaValue>): void {
  const { code, constants } = main
  const registers: LuaValue[] = []
  const constantOrRegister = (operand: number): LuaValue =>
    (operand & 0x100 ? constants[operand & 0xff] : registers[operand]) ?? null
  const asTable = (value: LuaValue | undefined, pc: number): LuaTable => {
    if (value instanceof Map) return value
    throw new Error(`Lua instruction ${pc} indexes a value that is not a table`)
  }

  for (let pc = 0; pc < code.length; pc++) {
    const instruction = code[pc]!
    const op = instruction & 0x3f
    const a = (instruction >>> 6) & 0xff
    const c = (instruction >>> 14) & 0x1ff
    const b = instruction >>> 23
    const bx = instruction >>> 14

    switch (op) {
      case Op.Move:
        registers[a] = registers[b] ?? null
        break
      case Op.LoadK:
        registers[a] = constants[bx] ?? null
        break
      case Op.LoadBool:
        registers[a] = b !== 0
        if (c !== 0) pc++
        break
      case Op.LoadNil:
        for (let register = a; register <= b; register++) registers[register] = null
        break
      case Op.GetGlobal:
        registers[a] = globals.get(constants[bx] as string) ?? null
        break
      case Op.GetTable:
        registers[a] = asTable(registers[b], pc).get(constantOrRegister(c)) ?? null
        break
      case Op.SetGlobal:
        globals.set(constants[bx] as string, registers[a] ?? null)
        break
      case Op.SetTable:
        asTable(registers[a], pc).set(constantOrRegister(b), constantOrRegister(c))
        break
      case Op.NewTable:
        registers[a] = new Map()
        break
      case Op.SetList: {
        if (b === 0) throw new Error(`Lua instruction ${pc}: open-ended table constructor is not supported`)
        // A batch number of 0 means the real number is in the next instruction.
        const batch = c === 0 ? code[++pc]! : c
        const table = asTable(registers[a], pc)
        for (let index = 1; index <= b; index++) {
          table.set((batch - 1) * FIELDS_PER_FLUSH + index, registers[a + index] ?? null)
        }
        break
      }
      case Op.Closure:
        registers[a] = new LuaFunction()
        // One extra instruction follows per captured variable.
        pc += main.children[bx]!.upvalueCount
        break
      case Op.Return:
        return
      default:
        throw new Error(`Lua instruction ${pc}: opcode ${op} is not supported`)
    }
  }
}
