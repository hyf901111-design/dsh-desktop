export function imageBriefText(text: string): string
export function canvasLayoutIntent(text: string): 'edit' | 'discuss' | undefined
export function canvasReadIntent(text: string, automatic?: boolean): boolean
export function imageFactoryNeedsCanvas(text: string, targeted?: boolean, currentCanvas?: boolean): boolean
export function startsNewImage(prompt: string): boolean
