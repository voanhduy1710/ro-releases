// Phase breakdown of the 8 h L30 pay_dun00 case: blow by blow vs rates (unwatched advance), per seed, one JSON line each.
// Usage (from packages/game-core): npx tsx ../../tools/sim/scripts/drift-phases.mts <firstSeed> <count> <hours> <level> <map> <sliceMs> [variantName overridesJson]
const ROOT = new URL('../../../packages/game-core/src', import.meta.url).href
const { loadTestData } = await import(`${ROOT}/data/test-data.ts`)
const { advance } = await import(`${ROOT}/engine/advance.ts`)
const { potionSwordman } = await import(`${ROOT}/background/test-kit.ts`)
const { isRateFighting } = await import(`${ROOT}/background/rates.ts`)
const { tuning } = await import(`${ROOT}/tuning.ts`)
// argv: first count hours level map slice variantName overridesJson
if (process.argv[9]) Object.assign(tuning, JSON.parse(process.argv[9]))

const [first, count, hours, level, map, slice] = process.argv.slice(2)
const FIRST = Number(first ?? 1)
const COUNT = Number(count ?? 10)
const HOURS = Number(hours ?? 8)
const LEVEL = Number(level ?? 30)
const MAP = map ?? 'pay_dun00'
const SLICE = Number(slice ?? 15_000)
const data = loadTestData()
const HOUR = 3_600_000

function totalBaseExp(c: any): number {
  const table = data.expTable(c.job, 'base')?.exp ?? []
  let sum = c.baseExp
  for (let l = 1; l < c.baseLevel; l++) sum += table[l - 1] ?? 0
  return sum
}

type Side = Record<string, number>
function side(start: any, watched: boolean): Side {
  const out: Side = { exp: 0, kills: 0, wipes: 0, trips: 0, heldAt: -1, potions: 0, measures: 0,
    tFight: 0, tSearch: 0, tRest: 0, tRate: 0, tRateDown: 0, tTravel: 0, tTown: 0, tHeld: 0, tIdle: 0, tDownMap: 0,
    expOnMap: 0, levelEnd: 0, wipesH1: 0, wipesH2: 0, wipesH3: 0, wipesH4: 0 }
  let state = start
  const before = totalBaseExp(state.characters.c1)
  const end = start.clockMs + HOURS * HOUR
  const t0 = start.clockMs
  while (state.clockMs < end) {
    const p = state.parties.p1
    const c = state.characters.c1
    const k = p.activity.kind
    const dt = Math.min(SLICE, end - state.clockMs)
    // classify the state at the slice's start
    if (k === 'held') out.tHeld += dt
    else if (k === 'travelling') out.tTravel += dt
    else if (k === 'restocking') out.tTown += dt
    else if (k === 'idle') out.tIdle += dt
    else if (watched) {
      if (c.hp <= 0) out.tDownMap += dt
      else if (p.encounter !== null) out.tFight += dt
      else if (k === 'resting') out.tRest += dt
      else out.tSearch += dt
    } else {
      if (p.encounter !== null || !isRateFighting(p)) out.tFight += dt
      else if (c.hp <= 0) out.tRateDown += dt
      else out.tRate += dt
    }
    const r = watched ? advance(state, data, dt) : advance(state, data, dt, [], { backgroundProgress: true })
    const wasOnMap = k === 'fighting' || k === 'resting'
    const e0 = totalBaseExp(state.characters.c1)
    state = r.state
    if (wasOnMap) out.expOnMap += totalBaseExp(state.characters.c1) - e0
    for (const e of r.events) {
      if (watched && e.kind === 'exp' && e.base > 0) out.kills++
      if (!watched && e.kind === 'backgroundProgress') {
        for (const n of Object.values(e.kills) as number[]) out.kills += n
        out.trips += e.townTrips
        for (const u of Object.values(e.used) as any[]) for (const n of Object.values(u) as number[]) out.potions += n
      }
      if (watched && e.kind === 'itemUsed') out.potions++
      if (watched && e.kind === 'travelStarted' && e.reason === 'restock') out.trips++
      if (e.kind === 'partyWiped') {
        out.wipes++
        const h = Math.min(4, 1 + Math.floor(((e.atMs - t0) / HOUR) / (HOURS / 4)))
        out[`wipesH${h}`]++
      }
      if (e.kind === 'partyHeld' && out.heldAt < 0) out.heldAt = (e.atMs - t0) / HOUR
    }
  }
  out.exp = totalBaseExp(state.characters.c1) - before
  out.levelEnd = state.characters.c1.baseLevel
  out.measures = state.parties.p1.background?.measures ?? 0
  return out
}

for (let seed = FIRST; seed < FIRST + COUNT; seed++) {
  const start = potionSwordman(data, MAP, LEVEL, 30, seed)
  const t = Date.now()
  const blow = side(start, true)
  const tb = Date.now() - t
  const rates = side(start, false)
  const tr = Date.now() - t - tb
  console.log(JSON.stringify({ seed, blow, rates, ms: [tb, tr] }))
}
