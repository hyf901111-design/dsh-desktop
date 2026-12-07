import { createContext, useContext, useEffect, useRef, useState } from 'react'

export const ContactAvatars = createContext<{
  accountId: string
  revisions: ReadonlyMap<string, string>
  load(id: string, revision: string): Promise<string | undefined>
} | null>(null)

export function useContactAvatar(personId?: string) {
  const target = useRef<HTMLSpanElement>(null)
  const service = useContext(ContactAvatars)
  const revision = personId ? service?.revisions.get(personId) : undefined
  const load = service?.load
  const key = service && personId && revision ? service.accountId + '/' + personId + '/' + revision : undefined
  const [result, setResult] = useState<{ key: string; image: string }>()
  useEffect(() => {
    const node = target.current
    if (!key || !node || !personId || !revision || !load) return
    let active = true
    let retry: ReturnType<typeof setTimeout> | undefined
    const fetch = () => load(personId, revision).then(image => {
      if (active && image) setResult({ key, image })
    })
    const start = () => { void fetch().catch(() => {
      if (active) retry = setTimeout(() => { void fetch().catch(() => {}) }, 4000)
    }) }
    const Observer = node.ownerDocument.defaultView?.IntersectionObserver
    const observer = Observer && new Observer(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return
      observer?.disconnect()
      start()
    }, { rootMargin: '80px' })
    if (observer) observer.observe(node)
    else start()
    return () => { active = false; observer?.disconnect(); clearTimeout(retry) }
  }, [key, load, personId, revision])
  return { target, image: result?.key === key ? result?.image : undefined }
}
