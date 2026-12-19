import {fileEditorLabel,fileEditorMode} from '../../src/shared/file-editor.mjs'

export function chatAppPreviewAction({sessionId,path,ready,managedId,dirty,english,publish}){
  if(!sessionId || !ready || managedId || typeof publish!=='function' || !/\.html?$/i.test(path)) return null
  return {
    type:'button',
    label:dirty ? english?'Save before publishing':'保存后可发布' : english?'Publish as app':'发布为应用',
    disabled:!!dirty,
    onClick:()=>{if(!dirty)publish(sessionId,{kind:'file',value:path})}
  }
}

// Apply once the editor has distinguished session files from managed files.
export function patchChatAppPreview(source) {
  const marker='/* odyssey:chat-app-preview */'
  if(source.includes(marker))return source
  const anchor='!managedId && toolbar?.downloadUrl !== void 0'
  const editor='function EditorHost(props) {'
  if(source.split(anchor).length!==2 || source.split(editor).length!==2)throw Error('HTML app publishing toolbar anchor drifted')
  const render=`(() => {
            const action=chatAppPreviewAction({sessionId:scope.sessionId,path,ready:!showEmpty && load.status==='ready',managedId,dirty:toolbar?.dirty,
              english:document.documentElement.dataset.odysseyLocale==='en',publish:window.dshDesktop?.publishChatApp})
            return action && react_jsx_runtime.jsx(PptxToolbarAction,{...action,hint:true,className:sidebar_module_css_default.iconButton,
              'data-chat-app-preview-action':'', children:react_jsx_runtime.jsx('svg',{width:16,height:16,viewBox:'0 0 16 16',fill:'none',stroke:'currentColor',strokeWidth:1.4,strokeLinecap:'round',strokeLinejoin:'round','aria-hidden':true,
                children:react_jsx_runtime.jsx('path',{d:'M8 10V2m-3 3 3-3 3 3M2 8v4a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V8'})})})
          })(),`
  return source.replace(editor,marker+'\n'+chatAppPreviewAction.toString()+'\n'+editor).replace(anchor,render+anchor)
}

function SherlockNativeFileMenu(props) {
  const bridge = window.dshDesktop?.showFileContextMenu;
  const latest = react.useRef(props);
  latest.current = props;
  react.useEffect(() => {
    if (!props.open || typeof bridge !== 'function') return;
    let active = true;
    const items = props.items.map(({ id, label, disabled }) => ({ id, label, disabled }));
    bridge(items).then(id => {
      if (!active) return;
      if (id !== null && items.some(item => item.id === id && !item.disabled)) latest.current.onSelect(id);
      else latest.current.onClose();
    }).catch(() => { if (active) latest.current.onClose(); });
    return () => { active = false; };
  }, [props.open, bridge]);
  return typeof bridge === 'function' ? null : react_jsx_runtime.jsx(_deepseek_ai_dsh_client_ui_primitives.Menu, props);
}
function installChatAppFileAction(tree) {
  const item='...(rowMenu?.isDir === false && sessionId && window.dshDesktop?.openFileInEditor'
  const select='if (id === "open-editor") {'
  const entry=`...(rowMenu?.isDir === false && sessionId && window.dshDesktop?.publishChatApp && /(?:[.]html?|(?:^|[/\\\\])package[.]json)$/i.test(rowMenu.path)
              ? [{id:'publish-app',label:document.documentElement.dataset.odysseyLocale==='en'?'Publish as app':'发布为应用'}]
              : []),
            `
  const handler=`if (id === "publish-app") {
              window.dshDesktop.publishChatApp(sessionId,{kind:'file',value:target.path});
              return;
            }
            `
  if(tree.includes(entry) && tree.includes(handler))return tree
  if(tree.split(item).length!==2 || tree.split(select).length!==2 || tree.includes('"publish-app"') || tree.includes("id:'publish-app'"))
    throw Error('Chat app file menu anchors changed')
  return tree.replace(item,entry+item).replace(select,handler+select)
}

export function patchFigmaNativeFileMenu(source) {
  const marker = '/* odyssey:native-file-menu:20260912 */';
  const installed = source.includes(marker);
  const start = source.indexOf('function FileTree(props) {');
  const end = source.indexOf('\n\t\t//#endregion', start);
  if (start < 0 || end < start) throw Error('Native file menu tree boundary drifted');
  let tree = source.slice(start, end);
  if (source.includes('/* odyssey:file-editor-menu */'))
    return source.slice(0,start)+installChatAppFileAction(tree)+source.slice(end);
  const anchor = '(0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.Menu, {';
  if (!installed) {
    if (tree.split(anchor).length !== 2) throw Error('Native file menu callsite drifted');
    tree = tree.replace(anchor, '(0, react_jsx_runtime.jsx)(SherlockNativeFileMenu, {');
  }
  const items = 'items: [\n\t\t\t\t\t\t...rowMenu?.isDir === false';
  const select = 'if (id === "open-new-tab") {';
  if (tree.split(items).length !== 2 || tree.split(select).length !== 2) throw Error('File editor menu anchors changed');
  tree = tree.replace(items, `items: [
            ...(rowMenu?.isDir === false && sessionId && window.dshDesktop?.openFileInEditor && fileEditorMode(rowMenu.path)
              ? [{id:'open-editor',label:fileEditorLabel(fileEditorMode(rowMenu.path),document.documentElement.dataset.odysseyLocale==='en')}]
              : []),
            ...rowMenu?.isDir === false`);
  tree = tree.replace(select, `if (id === "open-editor") {
              void window.dshDesktop.openFileInEditor(target.path,sessionId,fileEditorMode(target.path)).catch(error=>setEditorOpenError(error.message));
              return;
            }
            ${select}`);
  const state = 'const [rowMenu, setRowMenu] = (0, react.useState)(null);';
  const surface = 'data[root] !== void 0 && renderLevel(root, 1)';
  if (tree.split(state).length !== 2 || tree.split(surface).length !== 2) throw Error('File editor status anchors changed');
  tree = tree.replace(state, state + "\nconst [editorOpenError,setEditorOpenError]=react.useState('');")
    .replace('const target = rowMenu;', "setEditorOpenError('');\nconst target = rowMenu;")
    .replace(surface, "editorOpenError && react_jsx_runtime.jsx('p',{role:'alert',children:editorOpenError}), " + surface);
  const helpers = '/* odyssey:file-editor-menu */\n' + fileEditorMode.toString() + '\n' + fileEditorLabel.toString() + '\n';
  return source.slice(0, start) + (installed ? '' : marker + '\n' + SherlockNativeFileMenu.toString() + '\n') + helpers + installChatAppFileAction(tree) + source.slice(end);
}
