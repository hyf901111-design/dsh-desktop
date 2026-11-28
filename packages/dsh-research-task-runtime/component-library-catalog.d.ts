export const componentLibraryCategories: readonly {id:string;name:string;icon:string;widgets:readonly string[]}[]
export const componentLibraryMenuCategories: typeof componentLibraryCategories
export function componentLibraryBuiltins():Array<{id:string;widget:string;category:string;name:string}>
export function componentLibraryMenuGroups<T extends {id:string}>(items:readonly T[]):Array<{id:string;name:string;icon:string;widgets:readonly string[];items:T[]}>
