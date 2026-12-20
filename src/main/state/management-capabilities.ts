import type {ManagementDependencies} from './management-helpers'
import {scheduledCapabilities} from './scheduled-capabilities'
import {integrationCapabilities} from './integration-capabilities'

export {taskRevision} from './scheduled-capabilities'
export type {TaskRequest} from './management-helpers'
export function managementCapabilities(deps:ManagementDependencies,instruction:string,current:()=>boolean){
  return {...scheduledCapabilities(deps,instruction,current),...integrationCapabilities(deps,instruction,current)}
}
