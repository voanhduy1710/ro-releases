import type { GameData } from '../data/game-data.ts'
import { tuning } from '../tuning.ts'

/**
 * The maps as a graph: an edge for every connection of `warps.json` whose kind is in `tuning.travelWarpKinds`.
 * Connections are one-way, as in the data. Travel follows the shortest route and costs the same for every map on
 * it (design 6.5).
 */

/** For one starting map: every map that can be reached, with the map it is entered from on a shortest route. */
type Reach = ReadonlyMap<string, string | null>

type Graph = {
  /** Map name to the maps one warp away, without doubles, in alphabetical order. */
  neighbours: Map<string, readonly string[]>
  /** Answers worked out so far, by starting map. */
  reach: Map<string, Reach>
}

/** One graph per `GameData`, built the first time it is asked for. It is not part of the game state. */
const graphs = new WeakMap<GameData, Graph>()

function graphOf(data: GameData): Graph {
  let graph = graphs.get(data)
  if (graph === undefined) {
    const neighbours = new Map<string, readonly string[]>()
    for (const map of data.maps()) {
      const next = new Set<string>()
      for (const warp of data.warpsFrom(map.name)) {
        if (warp.toMap !== map.name && tuning.travelWarpKinds.includes(warp.via)) next.add(warp.toMap)
      }
      if (next.size > 0) neighbours.set(map.name, [...next].sort())
    }
    graph = { neighbours, reach: new Map() }
    graphs.set(data, graph)
  }
  return graph
}

/** Breadth first from one map. Neighbours are visited in alphabetical order, so equal routes always tie the same way. */
function reachFrom(data: GameData, from: string): Reach {
  const graph = graphOf(data)
  let reach = graph.reach.get(from)
  if (reach === undefined) {
    const enteredFrom = new Map<string, string | null>([[from, null]])
    const queue = [from]
    for (let at = 0; at < queue.length; at++) {
      const here = queue[at] as string
      for (const next of graph.neighbours.get(here) ?? []) {
        if (enteredFrom.has(next)) continue
        enteredFrom.set(next, here)
        queue.push(next)
      }
    }
    reach = enteredFrom
    graph.reach.set(from, reach)
  }
  return reach
}

/** What a route may use besides walking: Kafra teleports, paid for by every member of the party. */
export type RouteOptions = { kafra: boolean; zeny: number; members: number }

/** A route and the zeny it costs the whole party (0 on foot). The cost is a plain number: copying the route loses nothing. */
export type RoutePlan = { route: string[]; cost: number }

/**
 * Zeny a route costs when walked from `from` by `members` travellers: for each step, free where a walking edge
 * exists, otherwise the cheapest Kafra edge's price times `members`. A step with no edge at all costs nothing here.
 * (The route leaves out its start, so the start has to be given.)
 */
export function routeCost(data: GameData, from: string, route: readonly string[], members: number): number {
  const graph = graphOf(data)
  let total = 0
  let at = from
  for (const next of route) {
    if (!(graph.neighbours.get(at) ?? []).includes(next)) {
      const edge = kafraEdges(data, at).find(([map]) => map === next)
      if (edge !== undefined) total += edge[1] * members
    }
    at = next
  }
  return total
}

/** One Kafra edge from `from`: where it goes and the price per traveller; the cheapest price for a pair of maps. */
function kafraEdges(data: GameData, from: string): [string, number][] {
  const cheapest = new Map<string, number>()
  for (const warp of data.warpsFrom(from)) {
    if (warp.via !== 'kafra' || warp.toMap === from) continue
    cheapest.set(warp.toMap, Math.min(cheapest.get(warp.toMap) ?? Infinity, warp.price ?? 0))
  }
  return [...cheapest].sort((a, b) => (a[0] < b[0] ? -1 : 1))
}

/**
 * The shortest route that the party can pay for, using Kafra edges as well as walking: layer by layer (one map
 * a layer), keeping for each map the cheapest way found so far; a way that is no cheaper than one with fewer maps
 * is dropped. The first layer that reaches `to` holds the answer, and its cheapest way wins.
 */
function routeWithKafra(data: GameData, from: string, to: string, options: RouteOptions): { route: string[]; cost: number } | null {
  const graph = graphOf(data)
  type Label = { cost: number; previous: Label | null; map: string }
  const best = new Map<string, number>([[from, 0]])
  let layer: Label[] = [{ cost: 0, previous: null, map: from }]
  while (layer.length > 0) {
    const next = new Map<string, Label>()
    for (const label of layer) {
      const steps: [string, number][] = [
        ...(graph.neighbours.get(label.map) ?? []).map((map): [string, number] => [map, 0]),
        ...kafraEdges(data, label.map).map(([map, price]): [string, number] => [map, price * options.members])
      ]
      for (const [map, price] of steps) {
        const cost = label.cost + price
        if (cost > options.zeny) continue
        const known = Math.min(best.get(map) ?? Infinity, next.get(map)?.cost ?? Infinity)
        if (cost >= known) continue
        next.set(map, { cost, previous: label, map })
      }
    }
    const reached = next.get(to)
    if (reached !== undefined) {
      const route: string[] = []
      for (let at: Label | null = reached; at !== null && at.previous !== null; at = at.previous) route.unshift(at.map)
      return { route, cost: reached.cost }
    }
    for (const [map, label] of next) best.set(map, Math.min(best.get(map) ?? Infinity, label.cost))
    layer = [...next.values()]
  }
  return null
}

/**
 * The shortest way from one map to another: the maps passed in order, without `from` and ending with `to`.
 * An empty list when both are the same map; null when no route exists or a map is unknown.
 *
 * Without `options` (or with `kafra` off) only walking counts. With `kafra` on, Kafra teleports join in: every
 * edge still costs one map, a Kafra edge costs its price times `members`, a route is used only when `zeny` pays
 * for all of it, and of routes with the same number of maps the cheapest wins. Walking wins a tie, being free.
 * `planRoute` also tells what the route costs.
 */
export function shortestRoute(data: GameData, from: string, to: string, options?: RouteOptions): string[] | null {
  return planRoute(data, from, to, options)?.route ?? null
}

/** `shortestRoute` with the zeny the route costs the party (0 on foot), the same route for the same arguments. */
export function planRoute(data: GameData, from: string, to: string, options?: RouteOptions): RoutePlan | null {
  if (data.map(from) === undefined || data.map(to) === undefined) return null
  const reach = reachFrom(data, from)
  let route: string[] | null = null
  if (reach.has(to)) {
    route = []
    for (let at: string | null = to; at !== null && at !== from; at = reach.get(at) ?? null) route.unshift(at)
  }
  const onFoot = route === null ? null : { route, cost: 0 }
  if (options === undefined || !options.kafra || from === to) return onFoot
  if (!(options.members >= 1) || !Number.isFinite(options.zeny) || options.zeny < 0) return onFoot
  const paid = routeWithKafra(data, from, to, options)
  if (paid === null || (route !== null && route.length <= paid.route.length)) return onFoot
  return paid
}

/** How many maps away `to` is from `from` (0 for the same map); null when there is no route. */
export function hopsBetween(data: GameData, from: string, to: string): number | null {
  return shortestRoute(data, from, to)?.length ?? null
}

/** Game time a route takes: 2 minutes for every map on it (owner's rule). */
export function travelMs(route: readonly string[]): number {
  return route.length * tuning.travelMsPerMap
}
