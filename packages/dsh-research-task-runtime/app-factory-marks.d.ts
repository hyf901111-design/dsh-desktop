import type {FactoryPreviewMarkTarget, FactoryPreviewMarkSubmission} from '../../src/shared/app-factory-preview-marks'

export function readFactoryMarkTarget(value:unknown):FactoryPreviewMarkTarget
export function readFactoryMarkSubmission(value:unknown,sessionId:string,projectId:string,previewKey:string):FactoryPreviewMarkSubmission|undefined
