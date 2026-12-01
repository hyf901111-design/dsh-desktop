export const WORKBENCH_LIBRARY_IDS: readonly string[]
export const WORKBENCH_LIBRARY_GUIDANCE: string
export const WORKBENCH_COMPANY_LIBRARY_GUIDANCE: string
export function workbenchCompanyScopeIssue(widget: string, panel:{title?:string;prompt?:string}, originalRequest?:string):string|undefined
export function resolveWorkbenchLibraryPanel(panel: any, originalRequest?:string, currentDirectory?:boolean): any
export function validateWorkbenchLinks(value: unknown, panels: any[], options?: {ignoreUnsupported?: boolean; omitOptionalLinks?: boolean}): {sourcePanel:number;targetPanel:number}[] | undefined
export function bindWorkbenchLibraryLinks<T extends {nodeId:string;artifact?:any}>(panels:T[], links?:{sourcePanel:number;targetPanel:number}[]):T[]

export function workbenchLinksRequested(text: string | undefined): boolean
