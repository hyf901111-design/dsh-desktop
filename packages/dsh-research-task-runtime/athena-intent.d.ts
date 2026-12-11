export function allowsAthenaApp(text: string, app: string, access: 'read' | 'write'): boolean
export function allowsAthenaSendMessage(text: string, recentHumanTexts?: string[]): boolean
export function allowsAthenaScheduleMessage(text: string, recentHumanTexts?: string[]): boolean
export function allowsAthenaDelegate(text: string, recentHumanTexts?: string[]): boolean
export function athenaDelegationDraft(text: string, quoted?: boolean): 'fresh' | 'continuation' | undefined
