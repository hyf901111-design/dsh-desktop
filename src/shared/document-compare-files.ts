export const documentCompareFileLimit = 16 * 1024 * 1024
export const documentCompareDropMarker = '<!-- odyssey-document-compare-drop-v1 -->'
export const documentCompareFormatMessage = '请选择 DOCX、可选中文本的 PDF、TXT 或 Markdown。'

export type DocumentCompareSide = 'left' | 'right'

export function documentCompareExtension(name: string) {
  const extension = /\.(docx|pdf|txt|md|markdown)$/iu.exec(name)?.[1]
  return extension?.toLowerCase()
}
