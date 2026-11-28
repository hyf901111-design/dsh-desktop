export type NoteMenuItem = { id: string; title: string; subtext: string; group: string; badge: string; icon: string; disabled?:boolean; children?: NoteMenuItem[] }
export type NoteMenuState = {
  sessionId: string; menuId: string; revision: number; dark: boolean; locale?: 'en'|'zh'; selectedIndex: number | undefined;
  anchor: { x: number; y: number; width: number; height: number }; items: NoteMenuItem[]
  submenu?: {parentId:string;categoryId?:string;selectedIndex:number;keyboardActive?:boolean}
}
export type NoteMenuEvent = { sessionId: string; owner: string; menuId: string; revision: number; action: 'select' | 'cancel' | 'open' | 'back'; itemId?: string; parentId?:string }
export interface NotesNativeMenu {
  sync(input: NoteMenuState, owner: string): void
  close(menuId?: string): void
}

export function noteMenuItem(state:NoteMenuState,id:string|undefined,parentId?:string):NoteMenuItem|undefined {
 if(!parentId)return state.items.find(item=>item.id===id)
 const parent=state.items.find(item=>item.id===state.submenu?.parentId)
 if(parentId===parent?.id)return parent.children?.find(item=>item.id===id)
 if(parentId===state.submenu?.categoryId)return parent?.children?.find(item=>item.id===parentId)?.children?.find(item=>item.id===id)
}
