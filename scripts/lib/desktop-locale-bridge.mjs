/** Publish the selected application locale to the isolated preload presentation layer. */
export function patchDesktopLocaleBridge(source) {
 const marker='/* odyssey:desktop-locale-bridge */'
 if(source.includes(marker))return source
 const anchor='const sync = (snapshot) => {'
 if(source.split(anchor).length!==2)throw Error('Locale sync anchor drifted')
 source=source.replace(anchor,anchor+`\n ${marker}\n if(typeof document!=='undefined')document.documentElement.dataset.odysseyLocale=snapshot.active==='en'?'en':'zh';`)
 return source.replace('ctx.on("locale/change", sync);','ctx.on("locale/change", sync);\n sync(locale.getSnapshot());')
}

export function patchDesktopResearchDefaults(source) {
 const before='title: "智能容器",'
 const after='title: typeof document!=="undefined" && document.documentElement.dataset.odysseyLocale==="en" ? "Smart container" : "智能容器",'
 if(source.includes(after))return source
 if(source.split(before).length!==2)throw Error('Container default-title anchor drifted')
 return source.replace(before,after)
}
export function patchEmptyHeaderTitles(source) {
 const marker='/* odyssey:localized-empty-header:v1 */'
 source=source
  .replace('"view.chat": "对话"', '"view.chat": "工作"')
  .replace('"view.chat": "Chat"', '"view.chat": "Work"')
  .replace('"research.right.conversation": "对话"', '"research.right.conversation": "工作"')
  .replace('"research.right.conversation": "Conversation"', '"research.right.conversation": "Work"')
  .replace('title = "对话";', 'title = "工作";')
  .replace('"message.branch": "在新对话中分支"', '"message.branch": "在新工作中分支"')
  .replace('"message.branch": "Branch into a new conversation"', '"message.branch": "Branch into new work"')
 if(source.includes(marker))return source
  .replace("chat:'New Session',research:", "chat:'New work',research:")
  .replace("chat:'新会话',research:", "chat:'新工作',research:")
  .replace("research:'New Research',notes:", "research:'New Board',notes:")
  .replace("research:'新研究',notes:", "research:'新看板',notes:")
 const before='{ chat: "新会话", research: "新研究", trajectory: "新轨迹" }[active?.id]'
 if(source.split(before).length!==2)throw Error('Empty header title anchor missing')
 return source.replace(before,`(document.documentElement.dataset.odysseyLocale==='en'?{chat:'New work',research:'New Board',trajectory:'New Trajectory'}:{chat:'新工作',research:'新看板',trajectory:'新轨迹'})[active?.id] ${marker}`)
}
