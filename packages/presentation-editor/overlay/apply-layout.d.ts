import type layouts from './efund-layouts.json'
type Layout = (typeof layouts)[number]
export function applyMaster<T extends {id:string; elements:unknown[]}>(layout:Layout,image:string,page:T,width:number,ratio:number,titleId?:string,firstPage?:number):T
export function updatePageNumbers(slides:{elements:unknown[]}[]):void
export function slotLabel(layout:Layout,role:string):string
export function layoutImage(art:string):Promise<string>
export function upgradeLayoutArtwork(deck:unknown):Promise<boolean>
