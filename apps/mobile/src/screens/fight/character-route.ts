/**
 * A route to the Character tab with a new `at` each time, so the same tab and character are applied again even
 * after the player moved away by hand (phase 2 fix 4). Plain, so pure modules (the away rows) can build it too.
 */
export function characterRoute(sub: string, characterId: string): string {
  return `/character?tab=${sub}&id=${characterId}&at=${Date.now()}`
}
