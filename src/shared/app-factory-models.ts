export type FactoryAssetInput = {url:string;name?:string;sourceUrl?:string;license?:string}
export type FactoryModelInput = FactoryAssetInput
export type ModelNames = {count:number;names:string[];omittedNames?:number}
export type FactoryAssetMetadata = {
  id:string;name:string;mimeType:string;url:string;sourceUrl?:string;license?:string;sha256:string;bytes:number
}
export type FactoryModel = FactoryAssetMetadata & {
  copyright?:string;requiredExtensions?:string[]
  nodes:ModelNames;meshes:ModelNames;skins:ModelNames;joints:ModelNames;animations:ModelNames
}
export type FactoryAssetReceipt = {imported:true;reused:boolean;asset:FactoryAssetMetadata|FactoryModel;readExample:string}
export type FactoryModelReceipt = {imported:true;reused:boolean;model:FactoryModel;readExample:string}
export type FactoryAssetSummary = Pick<FactoryAssetMetadata,'id'|'name'|'bytes'|'mimeType'>
export type FactoryModelSummary = Pick<FactoryModel,'id'|'name'|'bytes'>
export const glbMimeType = 'model/gltf-binary'
export const factoryModelId = /^glb-[a-f0-9]{64}$/
export const factoryAssetId = /^(?:asset|glb)-[a-f0-9]{64}$/
