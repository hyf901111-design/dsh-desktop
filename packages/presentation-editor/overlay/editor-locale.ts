import { ref } from 'vue'

export const editorLocale = ref('zh')
export const editorText = (zh: string, en: string) => editorLocale.value === 'en' ? en : zh

export function setEditorLocale(value: unknown) {
  if (value === 'en' || value === 'zh') editorLocale.value = value
}
