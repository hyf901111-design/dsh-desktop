import { positionFigmaCanvasContextMenu } from '../../src/shared/canvas-context-menu.mjs'
export { positionFigmaCanvasContextMenu }
export function patchFigmaCanvasContextMenu(source) {
  const downloadGroup='className: "rScV5Q_contextDownloadGroup",';
  if(!source.includes('/* odyssey:download-hover:v1 */')) {
    if(source.split(downloadGroup).length!==2)throw Error('Context download group missing');
    source=source.replace(downloadGroup,downloadGroup+`
      /* odyssey:download-hover:v1 */
      onMouseEnter:()=>{if(downloadBusyNodeId===null&&researchCanvasExportDescriptor(contextNode,sessionId)?.kind==='mind-map')setDownloadMenuNodeId(contextNode.id);},
      onMouseLeave:()=>setDownloadMenuNodeId(null),`);
  }
  const marker = '/* odyssey:canvas-context-menu:20260912 */';
  if (source.includes(marker)) return source;
  const anchor = 'function ResearchCanvas(';
  if (!source.includes(anchor)) throw Error('ResearchCanvas function missing');
  const menu = 'className: "rScV5Q_contextMenu",';
  if (source.split(menu).length !== 2) throw Error('Canvas context menu boundary drifted');
  const binding = 'ref: element => positionFigmaCanvasContextMenu(element, contextMenu, rootRef.current),';
  if (!source.includes(binding)) source = source.replace(menu, menu + '\n' + binding);
  return source.replace(anchor, marker + '\n' + positionFigmaCanvasContextMenu.toString() + '\n' + anchor);
}
