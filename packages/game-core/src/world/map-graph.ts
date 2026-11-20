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

/**
 * The shortest way from one map to another: the maps passed in order, without `from` and ending with `to`.
 * An empty list when both are the same map; null when no route exists or a map is unknown.
 */
export function shortestRoute(data: GameData, from: string, to: string): string[] | null {
  if (data.map(from) === undefined || data.map(to) === undefined) return null
  const reach = reachFrom(data, from)
  if (!reach.has(to)) return null
  const route: string[] = []
  for (let at: string | null = to; at !== null && at !== from; at = reach.get(at) ?? null) route.unshift(at)
  return route
}

/** How many maps away `to` is from `from` (0 for the same map); null when there is no route. */
export function hopsBetween(data: GameData, from: string, to: string): number | null {
  return shortestRoute(data, from, to)?.length ?? null
}

/** Game time a route takes: 2 minutes for every map on it (owner's rule). */
export function travelMs(route: readonly string[]): number {
  return route.length * tuning.travelMsPerMap
}
