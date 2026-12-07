export type AthenaModel = { provider: string; model: string }

export const defaultAthenaModel: Readonly<AthenaModel>
export function readAthenaModel(value: unknown): AthenaModel | undefined
