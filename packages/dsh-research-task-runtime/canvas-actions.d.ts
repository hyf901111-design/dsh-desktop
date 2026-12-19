import type { ClientCapabilityArguments } from './client-capabilities.js'

export type CanvasBounds = { x: number; y: number; width: number; height: number }
export type CanvasField = { type: string; minimum?: number; maximum?: number; maxLength?: number; enum?: string[]; description?: string }
export type CanvasFields = Record<string, CanvasField>
export type CanvasNodeSummary = {
  id: string
  title?: string
  kind: string
  bounds: CanvasBounds
  capabilities: { fields: CanvasFields; remove: boolean }
  content?: Record<string, unknown>
}
export type CanvasInspection = {
  revision: string
  total: number
  writable: boolean
  nodes: CanvasNodeSummary[]
  selectedIds: string[]
  undoActionId: string | null
  operations: string[]
  presentation?: Record<string, unknown>
  presentationFields?: CanvasFields
  presentationWritable?: boolean
}
type MaybeAsync<T> = T | Promise<T>
type Options = { isCancelled?(): boolean }
type Apply = ClientCapabilityArguments['canvas.apply']
type Mutation = { status: 'unchanged' | 'applied' | 'pending'; revision: string; changedIds: string[]; actionId?: string; canUndo?: boolean; message?: string }
type Node = CanvasBounds & { id: string }
type Collection = 'files' | 'artifacts'
type CanvasState = { files: Node[]; artifacts: Node[]; selection: { selectedNodeIds: string[]; orderedFileIds: string[] } }
export function createCanvasActionController<T extends CanvasState>(adapter: {
  snapshot(): T
  canWrite(): boolean
  describe(node:T[Collection][number],collection:Collection): CanvasFields
  validate(node:T[Collection][number],collection:Collection,changes:Record<string,unknown>): T[Collection][number] | undefined
  arrange(state:T): Partial<T>
  commit(next:T,before:T): MaybeAsync<void>
  undo(): MaybeAsync<boolean>
  ready?(): MaybeAsync<void>
  flush?(): MaybeAsync<void>
  presentation?(): Record<string,unknown>
  applyPresentation?(fields:Record<string,unknown>): MaybeAsync<boolean>
  readyPresentation?(): MaybeAsync<void>
  canChangePresentation?(): boolean
  describePresentation?(): CanvasFields
}): {
  inspect(args?:{ids?:string[]}): Promise<CanvasInspection>
  apply(args:{requestId:string; revision:string; expectedSelection?:string[]; changes:Apply['operations']},options?:Options): Promise<Mutation>
  undo(args:{requestId:string;revision:string;actionId:string},options?:Options): Promise<Mutation>
}
