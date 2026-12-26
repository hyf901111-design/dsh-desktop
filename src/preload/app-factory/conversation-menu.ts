import { factoryMenuItem, type FactoryEditorMenuOptions, type showFactoryEditorMenu } from './editor-menu'

type Conversation = {id: string; title: string; updatedAt: number}
type Menu = ReturnType<typeof showFactoryEditorMenu>

function visibleConversations(doc: Document): Conversation[] {
  const win = doc.defaultView!
  const requestId = win.crypto.randomUUID()
  let entries: Conversation[] = []
  const receive = (event: Event) => {
    const response = (event as CustomEvent).detail
    if (response?.requestId === requestId) entries = response.entries
  }
  doc.addEventListener('sherlock:app-factory-chat-catalog', receive)
  try {
    doc.dispatchEvent(new win.CustomEvent('sherlock:app-factory-chat-catalog-request', {
      cancelable:true, detail:{requestId}
    }))
  } finally { doc.removeEventListener('sherlock:app-factory-chat-catalog', receive) }
  return entries
}

export async function factoryConversationMenu(doc: Document, anchor: HTMLButtonElement, options: {
  projectId: string
  office?: { label(id: string): {title: string; status?: string} | undefined; show(): void }
  current(): boolean
  editorMenu(anchor: HTMLButtonElement, options: FactoryEditorMenuOptions): Menu | undefined
  close(): void
  conversations(ids: string[]): Promise<string[]>
  bind(id: string): Promise<void>
  report(error: unknown): void
}) {
  const win = doc.defaultView!
  const office = options.office
  const action = doc.createElement('button')
  action.type = 'button'
  action.textContent = '关联已有对话'
  factoryMenuItem(action, 'add')
  const menu = options.editorMenu(anchor, {
    title:office ? '会话历史' : '项目对话',
    section:office ? '本次登录的会话' : '对话历史', align:office ? 'end' : 'start', actions:office ? [] : [action]
  })
  if (!menu) return
  const { list } = menu
  const available = visibleConversations(doc)
  const byId = new Map(available.map(entry=>[entry.id,entry]))
  const active = () => options.current() && list.isConnected
  const search = doc.createElement('input')
  search.type = 'search'
  search.className = 'af-conversation-search'
  search.placeholder = '搜索对话标题'
  search.setAttribute('aria-label', search.placeholder)
  const message = (value: string) => {
    const text = doc.createElement('p')
    text.className = 'af-menu-empty'
    text.textContent = value
    list.replaceChildren(text)
  }
  let linked: string[], linking = false, selecting = false
  function render() {
    const term = search.value.trim().toLocaleLowerCase()
    const rows = linking
      ? available.filter(item=>!linked.includes(item.id) && item.title.toLocaleLowerCase().includes(term))
        .sort((a,b)=>b.updatedAt-a.updatedAt).slice(0,60)
      : linked.map(id=>byId.get(id)).filter((item): item is Conversation=>!!item)
    const visible = rows.map(entry => ({ entry, session: office?.label(entry.id) })).filter(row => !office || row.session)
    if (!visible.length) return message(office ? '暂无会话记录。' : linking ? '没有匹配的对话。' : '这个项目还没有已关联的对话。')
    list.replaceChildren(...visible.map(({entry, session})=>{
      const row = doc.createElement('button')
      row.type = 'button'
      row.textContent = session?.title ?? entry.title
      factoryMenuItem(row,'conversation',{timestamp:entry.updatedAt || undefined, status:session?.status,
        checked:entry.id === doc.body.dataset.appFactoryChatSession})
      if (session) {
        row.classList.add('af-office-session')
        const info = doc.createElement('span')
        info.className = 'af-office-session-info'
        info.append(...row.querySelectorAll('time, .af-menu-state'))
        row.querySelector('.af-menu-label')!.after(info)
      }
      row.onclick = async () => {
        if (selecting || !active()) return
        selecting = true
        try {
          await options.bind(entry.id)
          if (!active()) return
          options.close()
          office?.show()
          doc.dispatchEvent(new win.CustomEvent('sherlock:app-factory-open-chat', {detail:{projectId:options.projectId,sessionId:entry.id}}))
        } catch (error) { if (active()) options.report(error) }
        finally { selecting = false }
      }
      return row
    }))
  }
  action.disabled = true
  message(office ? '正在读取会话…' : '正在读取项目对话…')
  try { linked = await options.conversations([...byId.keys()]) }
  catch (error) { if (active()) message(error instanceof Error ? error.message : String(error)); return }
  if (!active()) return
  if (office) {
    render()
    const selected = list.querySelector<HTMLButtonElement>('[aria-checked=true]') ?? list.querySelector('button')
    selected?.focus()
    return
  }
  action.disabled = false
  action.onclick = () => {
    linking = !linking
    search.value = ''
    action.querySelector('.af-menu-label')!.textContent = linking ? '返回项目对话' : '关联已有对话'
    if (linking) { list.before(search); search.focus() }
    else search.remove()
    render()
  }
  search.oninput = render
  render()
}
