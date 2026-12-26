type Person = {id:string; name:string; owner:string; mine:boolean}
export function memberName(person:Person,people:Person[]):string
export function mentions(text:string,people:Person[]):{ids:string[]; body:string; error?:string}
export function spokenMentions(text:string,people:Person[]):string
export const broadcastId: '@broadcast'
