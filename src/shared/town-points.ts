// Town points are cosmetic and account-bound. A price is the cost of that
// step, never the total paid since move-in.
export const uploadPoints = 10
export const dailyUploads = 10
export const homeLevels = [
  { level: 1, name: '林间小筑', cost: 0 },
  { level: 2, name: '庭院洋房', cost: 30 },
  { level: 3, name: '山景别墅', cost: 70 },
] as const

export type HomeLevel = (typeof homeLevels)[number]['level']
export type TownWallet = { balance: number; today: number; level: HomeLevel }
export function isHomeLevel(n: unknown): n is HomeLevel {
  return n === 1 || n === 2 || n === 3
}
export function readWallet(input: unknown): TownWallet | undefined {
  if (!input || typeof input !== 'object') return
  const { balance, today, level } = input as Partial<TownWallet>
  if (
    !isHomeLevel(level) ||
    typeof balance !== 'number' ||
    !Number.isSafeInteger(balance) ||
    balance < 0 ||
    typeof today !== 'number' ||
    !Number.isSafeInteger(today) ||
    today < 0 ||
    today > dailyUploads
  )
    return
  return { level, balance, today }
}
