export type FactoryModelInput = {url:string;name?:string;sourceUrl?:string;license?:string}
export type ModelNames = {count:number;names:string[];omittedNames?:number}
export type FactoryModel = {
  id:string;name:string;url:string;sourceUrl?:string;license?:string;copyright?:string;requiredExtensions?:string[];sha256:string;bytes:number
  nodes:ModelNames;meshes:ModelNames;skins:ModelNames;joints:ModelNames;animations:ModelNames
}
export type FactoryModelReceipt = {imported:true;reused:boolean;model:FactoryModel;readExample:string}
export type FactoryModelSummary = Pick<FactoryModel,'id'|'name'|'bytes'>
export const factoryModelId = /^glb-[a-f0-9]{64}$/
