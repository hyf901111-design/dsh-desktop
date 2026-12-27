export function sidebarUsageSnapshot(): string
export function sidebarUsageTimes(): Record<string,number>
export function sidebarContentTimes(): Record<string,number>
export function recordSidebarSessionUse(id:string|undefined):void
export function recordSidebarDirectoryUse(id:string|undefined):void
export function menuBarRecency(openedId?:string):Array<[string,number]>
export function subscribeSidebarUsage(listener:()=>void):()=>void
export function canvasCommitHeader(source:string):string
export function patchCanvasSessionActivity(source:string):string
export function patchSidebarSessionExperience(source:string):string
export function flushSpreadsheetBeforeSessionChange(doc: Document, destination?: string): Promise<void> | undefined
