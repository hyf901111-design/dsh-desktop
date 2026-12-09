import { exactFactoryIconSubject } from '../../../packages/dsh-research-task-runtime/app-factory-icon-subjects.js'
import { factorySubjectIcon } from './icon-library'

export function describedFactoryIcon(description: string, reserved: ReadonlySet<string>): string | undefined {
  // Strip only request wording. The remaining subject must match in full so a
  // modifier, a second object or a requested emblem reaches the image provider.
  const subject = description.normalize('NFKC').trim().toLowerCase()
    .replace(/[。.!！]+$/u, '').trim()
    .replace(/^(?:请\s*)?(?:[帮给]我\s*)?(?:绘制|设计|生成|画)(?:一下|出)?\s*/u, '')
    .replace(/^(?:please\s+)?(?:draw|design|generate)\s+/u, '')
    .replace(/^(?:一[个枚辆艘只架台把顶副座张]|an?\s+)\s*/u, '')
    .replace(/\s*(?:的)?(?:应用图标|图标)$|\s+icon$/u, '').trim()
  const label = exactFactoryIconSubject(subject)
  if (!label) return
  for (const candidate of label === '卡车' ? ['卡车', '货车'] : [label]) {
    const icon = factorySubjectIcon(candidate)
    if (icon && !reserved.has(icon)) return icon
  }
}
