import { readFile } from 'node:fs/promises'
import { expect, it } from 'vitest'
import { buildSherlockAboutInfo } from '../src/preload/about-info'
import { updateReleaseNoteBlocks } from '../src/preload/update-view'
it.each(['zh','en'] as const)('includes both 0.9.10 and 0.9.11 in the %s About history', locale => {
 const notes=buildSherlockAboutInfo('0.9.11',locale).releaseNotes
 expect(notes.slice(0,2).map(n=>n.version)).toEqual(['0.9.11','0.9.10'])
 expect(notes[0]!.items.length).toBeGreaterThan(3)
 expect(notes[1]!.items.length).toBeGreaterThan(3)
})


it.each(['zh', 'en'] as const)('shows 1.4.0 before retained 1.3.5 history in %s', locale => {
 const current = buildSherlockAboutInfo('1.4.0', locale)
 const previous = buildSherlockAboutInfo('1.3.5', locale)
 expect(current.version).toBe('1.4.0')
 expect(current.releaseNotes.slice(0, 2).map(note => note.version)).toEqual(['1.4.0', '1.3.5'])
 expect(current.releaseNotes[0]!.date).toBe('2026-10-27')
 expect(current.releaseNotes[0]!.items).toHaveLength(17)
 expect(new Set(current.releaseNotes[0]!.items).size).toBe(17)
 expect(current.releaseNotes.slice(1)).toEqual(previous.releaseNotes)
 expect(previous.releaseNotes.some(note => note.version === '1.4.0')).toBe(false)
})

it.each(['zh', 'en'] as const)('shows 1.4.1 before the complete retained 1.4.0 history in %s', locale => {
 const current = buildSherlockAboutInfo('1.4.1', locale)
 const previous = buildSherlockAboutInfo('1.4.0', locale)
 expect(current.version).toBe('1.4.1')
 expect(current.releaseNotes.slice(0, 2).map(note => note.version)).toEqual(['1.4.1', '1.4.0'])
 expect(current.releaseNotes[0]!.date).toBe('2026-10-27')
 expect(current.releaseNotes[0]!.items).toHaveLength(10)
 expect(new Set(current.releaseNotes[0]!.items).size).toBe(10)
 expect(current.releaseNotes.slice(1)).toEqual(previous.releaseNotes)
 expect(previous.releaseNotes.some(note => note.version === '1.4.1')).toBe(false)
})

it.each([
  ['1.8.1', '1.8.0', 19, '2026-11-29'],
  ['1.8.2', '1.8.1', 5, '2026-11-29'],
  ['1.8.3', '1.8.2', 4, '2026-11-29'],
  ['1.8.4', '1.8.3', 7, '2026-11-30'],
  ['1.8.5', '1.8.4', 8, '2026-12-01'],
  ['1.8.6', '1.8.5', 9, '2026-12-02'],
  ['1.8.7', '1.8.6', 6, '2026-12-03'],
  ['1.8.8', '1.8.7', 5, '2026-12-03'],
  ['1.9.1', '1.9.0', 6, '2026-12-06'],
  ['1.9.2', '1.9.1', 8, '2026-12-07'],
  ['1.9.5', '1.9.4', 5, '2026-12-08'],
  ['1.9.6', '1.9.5', 3, '2026-12-09']
] as const)('includes the full published %s history in About', async (version, previousVersion, count, date) => {
  const published = await readFile(new URL(`../docs/releases/sherlock-${version}.md`, import.meta.url), 'utf8')
  const notes = published.split('\n## 发布范围\n')[0]!
  if (version === '1.8.8') expect(notes).not.toContain('*')

  for (const locale of ['zh', 'en'] as const) {
    const publishedItems = updateReleaseNoteBlocks(notes, locale).flatMap((block) =>
      block.kind === 'list' ? block.items.map((item) => item.replace(/^\*\*(.*?)\*\* · /, '$1 · ')) : []
    )
    // The 1.9.4 rename updated these labels in About while the published notes kept their original wording.
    const displayItems = previousVersion.startsWith('1.8.') || version === '1.9.1' || version === '1.9.2'
      ? publishedItems.map(item => locale === 'zh'
        ? item.replaceAll('对话首页', '工作首页').replaceAll('新建对话', '新建工作')
          .replaceAll('新对话入口', '新工作入口').replaceAll('易沟通', '聊天')
        : item.replace(/^Messaging(?= · | agents · )/, 'Chat').replace('hover over Messaging to', 'hover over Chat to'))
      : publishedItems
    const current = buildSherlockAboutInfo(version, locale).releaseNotes
    const previous = buildSherlockAboutInfo(previousVersion, locale).releaseNotes

    expect(publishedItems, locale).toHaveLength(count)
    expect(current[0], locale).toEqual({ version, date, items: displayItems })
    expect(current.slice(1), locale).toEqual(previous)
    expect(previous[0]?.version, locale).toBe(previousVersion)
  }
})

it('lists the same releases in both languages without repeating the three 0.9.5 fixes', async () => {
  const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
  const zh = buildSherlockAboutInfo(version, 'zh').releaseNotes
  const en = buildSherlockAboutInfo(version, 'en').releaseNotes
  expect(en.map(({ version, date }) => [version, date])).toEqual(
    zh.map(({ version, date }) => [version, date])
  )
  for (const releases of [zh, en]) {
    const fixes = releases.filter(note => note.version === '0.9.5')
    expect(fixes).toHaveLength(1)
    expect(fixes[0]?.items).toHaveLength(3)
    expect(fixes[0]?.title?.trim()).toBeTruthy()
  }
})

it.each(['zh', 'en'] as const)('ships the current package version in %s About history', async locale => {
  const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
  const current = buildSherlockAboutInfo(version, locale).releaseNotes[0]
  expect(current?.version).toBe(version)
  expect(current?.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  expect(current?.items.length).toBeGreaterThan(0)
  expect(current?.items.every(item => item.trim())).toBe(true)
})

it.each(['zh', 'en'] as const)('matches all 2.1.0 %s update items to About and preserves prior releases', async locale => {
  const published = await readFile(new URL('../docs/releases/sherlock-2.1.0.md', import.meta.url), 'utf8')
  const notes = published.split('\n## 发布验证\n')[0]!
  const items = updateReleaseNoteBlocks(notes, locale).flatMap(block => block.kind === 'list' ? block.items : [])
  const [latest, ...history] = buildSherlockAboutInfo('2.1.0', locale).releaseNotes
  expect(new Set(items).size).toBe(20)
  expect(latest).toMatchObject({ version: '2.1.0', date: '2026-12-28', items })
  expect(history).toEqual(buildSherlockAboutInfo('2.0.6', locale).releaseNotes)
})

it.each(['zh', 'en'] as const)('matches all 2.1.1 %s update items to About and preserves prior releases', async locale => {
  const published = await readFile(new URL('../docs/releases/sherlock-2.1.1.md', import.meta.url), 'utf8')
  const notes = published.split('\n## 发布验证\n')[0]!
  const items = updateReleaseNoteBlocks(notes, locale).flatMap(block => block.kind === 'list' ? block.items : [])
  const [latest, ...history] = buildSherlockAboutInfo('2.1.1', locale).releaseNotes
  expect(new Set(items).size).toBe(18)
  expect(latest).toMatchObject({ version: '2.1.1', date: '2026-12-29', items })
  expect(history).toEqual(buildSherlockAboutInfo('2.1.0', locale).releaseNotes)
})

it.each(['zh', 'en'] as const)('matches all 2.1.2 %s update items to About and preserves prior releases', async locale => {
  const published = await readFile(new URL('../docs/releases/sherlock-2.1.2.md', import.meta.url), 'utf8')
  const notes = published.split('\n## 发布验证\n')[0]!
  const items = updateReleaseNoteBlocks(notes, locale).flatMap(block => block.kind === 'list' ? block.items : [])
  const [latest, ...history] = buildSherlockAboutInfo('2.1.2', locale).releaseNotes
  expect(new Set(items).size).toBe(9)
  expect(latest).toMatchObject({ version: '2.1.2', date: '2026-12-29', items })
  expect(history).toEqual(buildSherlockAboutInfo('2.1.1', locale).releaseNotes)
})

it.each(['zh', 'en'] as const)('matches all 2.1.3 %s update items to About and preserves prior releases', async locale => {
  const published = await readFile(new URL('../docs/releases/sherlock-2.1.3.md', import.meta.url), 'utf8')
  const notes = published.split('\n## 发布验证\n')[0]!
  const items = updateReleaseNoteBlocks(notes, locale).flatMap(block => block.kind === 'list' ? block.items : [])
  const [latest, ...history] = buildSherlockAboutInfo('2.1.3', locale).releaseNotes
  expect(new Set(items).size).toBe(10)
  expect(latest).toMatchObject({ version: '2.1.3', date: '2026-12-30', items })
  expect(history).toEqual(buildSherlockAboutInfo('2.1.2', locale).releaseNotes)
})

it.each(['zh', 'en'] as const)('matches all 2.1.4 %s update items to About and preserves prior releases', async locale => {
  const published = await readFile(new URL('../docs/releases/sherlock-2.1.4.md', import.meta.url), 'utf8')
  const notes = published.split('\n## 发布验证\n')[0]!
  const items = updateReleaseNoteBlocks(notes, locale).flatMap(block => block.kind === 'list' ? block.items : [])
  const [latest, ...history] = buildSherlockAboutInfo('2.1.4', locale).releaseNotes
  expect(new Set(items).size).toBe(10)
  expect(latest).toMatchObject({ version: '2.1.4', date: '2026-12-30', items })
  expect(history).toEqual(buildSherlockAboutInfo('2.1.3', locale).releaseNotes)
})

it.each(['zh', 'en'] as const)('matches all 2.1.5 %s update items to About and preserves prior releases', async locale => {
  const published = await readFile(new URL('../docs/releases/sherlock-2.1.5.md', import.meta.url), 'utf8')
  const notes = published.split('\n## 发布验证\n')[0]!
  const items = updateReleaseNoteBlocks(notes, locale).flatMap(block => block.kind === 'list' ? block.items : [])
  const [latest, ...history] = buildSherlockAboutInfo('2.1.5', locale).releaseNotes
  expect(new Set(items).size).toBe(10)
  expect(latest).toMatchObject({ version: '2.1.5', date: '2026-12-31', items })
  expect(history).toEqual(buildSherlockAboutInfo('2.1.4', locale).releaseNotes)
})

it.each(['zh', 'en'] as const)('matches all 2.1.6 %s update items to About and preserves prior releases', async locale => {
  const published = await readFile(new URL('../docs/releases/sherlock-2.1.6.md', import.meta.url), 'utf8')
  const notes = published.split('\n## 发布验证\n')[0]!
  const items = updateReleaseNoteBlocks(notes, locale).flatMap(block => block.kind === 'list' ? block.items : [])
  const [latest, ...history] = buildSherlockAboutInfo('2.1.6', locale).releaseNotes
  expect(new Set(items).size).toBe(5)
  expect(latest).toMatchObject({ version: '2.1.6', date: '2026-12-31', items })
  expect(history).toEqual(buildSherlockAboutInfo('2.1.5', locale).releaseNotes)
})

it.each(['zh', 'en'] as const)('matches all 2.1.7 %s update items to About and preserves prior releases', async locale => {
  const published = await readFile(new URL('../docs/releases/sherlock-2.1.7.md', import.meta.url), 'utf8')
  const notes = published.split('\n## 发布验证\n')[0]!
  const items = updateReleaseNoteBlocks(notes, locale).flatMap(block => block.kind === 'list' ? block.items : [])
  const [latest, ...history] = buildSherlockAboutInfo('2.1.7', locale).releaseNotes
  expect(new Set(items).size).toBe(6)
  expect(latest).toMatchObject({ version: '2.1.7', date: '2026-12-31', items })
  expect(history).toEqual(buildSherlockAboutInfo('2.1.6', locale).releaseNotes)
})

it.each(['zh', 'en'] as const)('matches all 2.1.8 %s update items to About and preserves prior releases', async locale => {
  const published = await readFile(new URL('../docs/releases/sherlock-2.1.8.md', import.meta.url), 'utf8')
  const notes = published.split('\n## 发布验证\n')[0]!
  const items = updateReleaseNoteBlocks(notes, locale).flatMap(block => block.kind === 'list' ? block.items : [])
  const [latest, ...history] = buildSherlockAboutInfo('2.1.8', locale).releaseNotes
  expect(new Set(items).size).toBe(8)
  expect(latest).toMatchObject({ version: '2.1.8', date: '2027-01-02', items })
  expect(history).toEqual(buildSherlockAboutInfo('2.1.7', locale).releaseNotes)
})
