/** Shared display clock. Game speed and saved game time never affect animation timing. */
export const spriteNowMs = (): number => performance.now()
