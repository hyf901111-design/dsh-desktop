import React from 'react'
import { assistantBrief, type AssistantBrief, type AssistantPlan } from '../../shared/assistant-plan'
import { assistantGuideIds } from '../../shared/assistant-guides'
import { assistantGroupPermissions, ATHENA_PERSONA_LIMIT } from '../../shared/athena-profile'
import type { MessagingDirectory } from '../../shared/messaging'
import { Avatar } from './components'

export function SimpleBrief({ value, change, loading }: {
  value: AssistantBrief
  change(value: AssistantBrief): void
  loading: boolean
}) {
  return <div className="im-simple-brief">
    <label>
      <span>角色设定</span>
      <textarea rows={3} maxLength={ATHENA_PERSONA_LIMIT} value={value.role}
        placeholder="例如，做我的项目助理。用简洁的中文回复，先说结论。"
        onChange={event => change({ ...value, role: event.currentTarget.value })} />
    </label>
    <label>
      <span>希望它具备的能力</span>
      <textarea rows={4} maxLength={ATHENA_PERSONA_LIMIT} value={value.capabilities}
        placeholder="例如，查阅「项目复盘」文件夹，整理会议纪要，做成 PPT。记住我的汇报格式，仅供我使用。"
        onChange={event => change({ ...value, capabilities: event.currentTarget.value })} />
    </label>
    {loading ? <p role="status">正在匹配知识库和技能，核对记忆与权限…</p>
      : <p>点击「智能配置」后，EWork AI 会分析这两段文字。客户端在本机匹配可用资源，确认后才保存。</p>}
  </div>
}

type SkillCatalog = MessagingDirectory['assistantSkillCatalog']

export function SkillSyncNote({ catalog, selected, shared }: {
  catalog: SkillCatalog; selected: { id: string; name: string }[]; shared: boolean
}) {
  if (!catalog?.instructions) return <p>当前服务暂不支持技能同步，所选技能会先保存在本机。</p>
  const pending = selected.filter(item => item.id.startsWith('builtin:') && !catalog.native.includes(item.id) && !assistantGuideIds.includes(item.id))
  return <p>
    保存后自动同步技能。{shared ? '能与它聊天的人也可以调用。' : '当前仅你可以调用。'}
    自装技能只同步名称、说明和指令。
    {!!pending.length && <>当前服务尚不支持「{pending.map(item => item.name).join('」「')}」，暂时只能在本机使用。</>}
  </p>
}

export function PlanPreview({ plan, primary, accountId, skillCatalog }: { plan: AssistantPlan; primary: boolean; accountId: string; skillCatalog: SkillCatalog }) {
  const { settings, memory } = plan
  const access = assistantGroupPermissions(settings)
  const group = settings.groupMentionEnabled !== false
  const actions = [access.readFiles && '读取文件', access.device && '操作电脑', access.screenshot && '截图私聊预览',
    access.share && '确认后发到群里'].filter(Boolean)
  const readers = [settings.shareGroupKnowledge && '群成员', settings.shareContactCloudKnowledge && '联系人'].filter(Boolean)
  const use = memory.change ?? memory.enabled
  const memoryLabel = use === undefined ? '保持原设置' : (memory.change !== undefined ? '将' : '') + (use ? '开启' : '关闭')
  const { role, capabilities } = assistantBrief(settings.persona)
  const skills = plan.skills.map(skill => skill.name + (skill.available ? '' : '（已停用）'))
  const rows = [
    ['知识库', plan.knowledge + (readers.length ? ' · ' + readers.join('和') + '也可查阅' :
      settings.cloudKnowledge || settings.knowledgeFolderId ? ' · 仅自己可查' : '')],
    ['技能', skills.length ? skills.join('、') : '未匹配到额外技能，使用基础能力'],
    ['长期记忆', memoryLabel + (memory.count ? ' · 保留已有的 ' + memory.count + ' 条记忆' : '')],
    ['使用范围', !group ? '仅自己' : primary ? '群成员可以 @，联系人可以私聊' : '群成员可以 @ 它'],
    ...(group ? [['本机操作', actions.length ? '仅你可在群里发起 · ' + actions.join('、') : '已关闭群聊中的本机操作']] : []),
    ['角色设定', role],
    ['工作要求', capabilities]
  ]
  return <div className="im-plan-preview">
    <div className="im-plan-heading">
      <Avatar name={settings.name} character={settings.character} athena
        assistantOwnerId={primary ? accountId : undefined} appearance={settings.appearance} />
      <div>
        <strong data-ui-preserve="">{settings.name}</strong>
        <p role="status">{plan.source === 'ai' ? '已按你的描述生成配置，保存后生效。' : 'AI 暂不可用，已在本机按描述匹配。'}</p>
      </div>
    </div>
    {plan.notices.length > 0 && <div className="im-plan-notices" role="status">
      {plan.notices.map(text => <p key={text}>{text}</p>)}
      {plan.reviewRequired && <strong>请修改描述，或切到标准模式核对知识库后再保存。</strong>}
    </div>}
    <dl>{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd data-ui-preserve="">{value}</dd></div>)}</dl>
    {!!skills.length && <SkillSyncNote catalog={skillCatalog} selected={plan.skills} shared={group} />}
  </div>
}
