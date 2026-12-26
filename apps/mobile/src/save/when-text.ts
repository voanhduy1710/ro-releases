const pad = (value: number): string => String(value).padStart(2, '0')

/** "14:02", in the device's own time zone. */
export function clockText(ms: number): string {
  const date = new Date(ms)
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** "today 14:02", "yesterday 09:10" or "21 Nov 14:02", judged against `nowMs`. */
export function whenText(ms: number, nowMs: number): string {
  const day = (value: number): string => new Date(value).toDateString()
  if (day(ms) === day(nowMs)) return `today ${clockText(ms)}`
  if (day(ms) === day(nowMs - 86_400_000)) return `yesterday ${clockText(ms)}`
  const date = new Date(ms)
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  return `${date.getDate()} ${months[date.getMonth()]} ${clockText(ms)}`
}

/** The line on the Fight page while the game is not saved on this device: "Not saved since 14:05". */
export function notSavedText(lastSavedAtMs: number | null, nowMs: number): string {
  return lastSavedAtMs === null ? 'Not saved on this device yet' : `Not saved since ${whenText(lastSavedAtMs, nowMs).replace('today ', '')}`
}
