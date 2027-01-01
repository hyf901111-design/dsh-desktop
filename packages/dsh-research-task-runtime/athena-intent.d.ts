export const athenaApps: readonly ['browser', 'knowledge', 'image-factory', 'research', 'note', 'spreadsheet', 'presentation', 'scheduled', 'app-factory', 'plugin', 'settings', 'explore', 'messaging', 'manage-apps', 'new-chat', 'home', 'odyssey-cyclops', 'odyssey-sirens', 'odyssey-ithaca', 'published']
export function primaryAppTargets(text: string): string[]
export function publishedAppTitles(text: string): string[]
export function allowsAthenaApp(text: string, app: string, access: 'read' | 'write', primary?: boolean): boolean
export function allowsAthenaSendMessage(text: string, recentHumanTexts?: string[]): boolean
export function allowsAthenaScheduleMessage(text: string, recentHumanTexts?: string[]): boolean
export function allowsAthenaDelegate(text: string, recentHumanTexts?: string[]): boolean
export function athenaDelegationDraft(text: string, quoted?: boolean): 'fresh' | 'continuation' | undefined
