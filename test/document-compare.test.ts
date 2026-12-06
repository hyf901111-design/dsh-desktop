import { describe, expect, it } from 'vitest'
import { compareDocuments, textDocument } from '../src/preload/app-factory/document-compare/compare'

describe('document comparison', () => {
  it('matches later paragraphs after an insertion and keeps both original positions', () => {
    const old = textDocument('旧稿', '# 数据规范\n\n按时完成报送。\n\n留存 30 天。')
    const updated = textDocument('新稿', '# 数据规范\n\n新建专用台账。\n\n按时完成报送。\n\n留存 90 天。')
    const rows = compareDocuments(old, updated)
    expect(rows.map(row => row.kind)).toEqual(['equal', 'added', 'equal', 'modified'])
    expect(rows[2]).toMatchObject({ left: { number: 2 }, right: { number: 3 } })
    expect(rows[3]?.leftFragments?.filter(fragment => fragment.changed).map(fragment => fragment.text)).toEqual(['30'])
    expect(rows[3]?.rightFragments?.filter(fragment => fragment.changed).map(fragment => fragment.text)).toEqual(['90'])
  })

  it('distinguishes replacement from an unrelated insertion and deletion', () => {
    const rows = compareDocuments(
      textDocument('A', '开始\n为废弃设备办理手续。\n结束'),
      textDocument('B', '开始\n项目周三启动。\n结束')
    )
    expect(rows.map(row => row.kind)).toEqual(['equal', 'removed', 'added', 'equal'])
  })

  it('preserves numeric signs and decimal changes while ignoring horizontal spacing', () => {
    const rows = compareDocuments(textDocument('A', '同比 −5.2%\n维持  现状'), textDocument('B', '同比 +5.7%\n维持 现状'))
    expect(rows.map(row => row.kind)).toEqual(['modified', 'equal'])
    expect(rows[0]?.leftFragments?.find(fragment => fragment.changed)?.text).toBe('−5.2')
    expect(rows[0]?.rightFragments?.find(fragment => fragment.changed)?.text).toBe('+5.7')
  })
})
