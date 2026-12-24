/** The app version the check was taken from. */
export const release: string
/** The save version that release writes; it answers "update the game" to a higher one. */
export const saveVersion: number
/** What that release says is wrong with a save of its own version, or null when it loads it. */
export function shapeProblem(save: unknown): string | null
