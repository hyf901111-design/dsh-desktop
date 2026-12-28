export function closeDrawdown<T extends {date: string; close: number}>(bars: readonly T[], count: number): {
  days: T[]
  high: number
  low: number
  loss: number
  declines: {rate: number; peak: number}[]
  shortfall: number
} | undefined
