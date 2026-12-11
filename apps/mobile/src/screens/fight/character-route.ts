/** The Character tab on one character's sub-tab, with no nonce: for routes kept in data until a tap. */
export function characterPath(sub: string, characterId: string): string {
  return `/character?tab=${sub}&id=${characterId}`
}

/** A route with a new `at` nonce added at the moment of the tap, so the Character tab applies it again. */
export function withTapNonce(path: string): string {
  return `${path}&at=${Date.now()}`
}

/**
 * A route to the Character tab with a new `at` each time, so the same tab and character are applied again even
 * after the player moved away by hand (phase 2 fix 4). Plain, so pure modules (the away rows) can build it too.
 */
export function characterRoute(sub: string, characterId: string): string {
  return withTapNonce(characterPath(sub, characterId))
}
