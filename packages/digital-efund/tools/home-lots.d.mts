export const districtSize: number
export function districtOf(lot: number): number
export function districtCount(homes: readonly { lot: number }[]): number
export function address(lot: number): string
export function assignLots(members: string[], previous: [string,number][]): Map<string,number>

export function addressRange(page: number): string
