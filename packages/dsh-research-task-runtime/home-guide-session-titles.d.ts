export type HomeGuideSessionKind='board'|'note'|'ppt'|'report'|'workbench'|'spreadsheet'|'presentation-edit'|'image-poster'
export function legacyHomeGuideSessionTitle(kind:HomeGuideSessionKind,replay?:boolean):string
export function homeGuideSessionTitle(kind:HomeGuideSessionKind,replay?:boolean):string
export function isHomeGuideSessionTitle(kind:unknown,title:unknown):boolean
