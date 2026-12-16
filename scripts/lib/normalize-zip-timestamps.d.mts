export function normalizeZipTimestamps(filename: string): Promise<{ entries: number; size: number }>
export function verifyZipTimestamps(filename: string): Promise<{ entries: number; size: number }>
export function prepareUpdateZip(filename: string, previousFile?: string): Promise<{ entries: number; size: number }>
