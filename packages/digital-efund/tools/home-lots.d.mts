export const districtSize: number
export function districtOf(lot: number): number
export function districtCount(homes: readonly { lot: number }[]): number
export function address(lot: number): string
export function addressRange(page: number): string
export const outerPage: -1
export type OuterLot = { lot: number; x: number; z: number; gateX: number; gateZ: number; turn: number; landmark: string }
export const outerLots: readonly OuterLot[]
export function outerLot(lot: number): OuterLot | undefined
export function validLot(lot: number, pages?: number): boolean
