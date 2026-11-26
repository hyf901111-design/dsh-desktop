/** Coordinates are fractions of the visible preview at the time the author marked it. */
export type FactoryPreviewMarkRegion = {x:number; y:number; width?:number; height?:number}
export type FactoryPreviewMarkTarget = {
  kind:'point'|'rect'
  region:FactoryPreviewMarkRegion
  viewport:{width:number; height:number; scrollX:number; scrollY:number}
  path:string
  elements:Array<{tag:string; selector:string; text:string}>
  /** The same region relative to the underlying element, for scroll and responsive layouts. */
  anchor?:{selector:string; region:FactoryPreviewMarkRegion}
}
export type FactoryPreviewMark = {id:string; ordinal:number; target:FactoryPreviewMarkTarget; comment:string; referenced:boolean}
export type FactorySavedPreviewMark = Pick<FactoryPreviewMark,'id'|'target'|'comment'>
export type FactoryPreviewMarkStorageRequest = Pick<FactoryPreviewMarkSubmission,'sessionId'|'previewKey'> & (
  | {op:'read'}
  | {op:'add';id:string;target:FactoryPreviewMarkTarget}
  | {op:'comment';id:string;comment:string}
  | {op:'remove'|'restore';id:string}
)
export type FactoryPreviewMarkSubmission = {
  projectId:string; sessionId:string; previewKey:string
  marks:Array<Omit<FactoryPreviewMark,'referenced'>>
}
export const factoryPreviewMarkEvent = 'sherlock:app-factory-preview-mark'
export const factoryPreviewMarksEvent = 'sherlock:app-factory-preview-marks'
export type FactoryPreviewMarkAction =
  | {op:'read'|'close'|'undo'}
  | {op:'add'; id:string; target:FactoryPreviewMarkTarget}
  | {op:'comment'; id:string; comment:string}
  | {op:'remove'|'reference'; id:string}
export type FactoryPreviewMarkRequest = {projectId:string; previewKey:string; sessionId?:string} & FactoryPreviewMarkAction
export type FactoryPreviewMarkSnapshot = {
  projectId:string; previewKey:string; sessionId?:string; marks:FactoryPreviewMark[]; revealId?:string; submittedIds?:string[]; error?:string
}

export async function factoryPreviewKey(html:string) {
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(html))
  return Array.from(new Uint8Array(bytes),value=>value.toString(16).padStart(2,'0')).join('')
}
