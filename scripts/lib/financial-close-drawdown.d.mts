export function confirmedDailyCloses<T extends {date:string}>(bars: readonly T[], asOf: number): readonly T[]
export function nextMainlandCloseCheck(now: number): number
export function closeDrawdown<T extends {date: string; close: number}>(bars: readonly T[], count: number): {
  days: T[]
  high: number
  low: number
  /** First closing recovery after the trough, or -1 if absent. */
  recovery: number
  loss: number
  declines: {rate: number; peak: number}[]
  shortfall: number
} | undefined
