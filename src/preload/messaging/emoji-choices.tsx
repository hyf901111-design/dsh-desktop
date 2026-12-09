import React from 'react'
import { messagingEmojiGroups, messagingEmojiNames } from '../../shared/messaging-emoji'

export function EmojiChoices({ select, disabled, recent = [] }: {
  select: (emoji: string) => void; disabled?: boolean; recent?: readonly string[]
}) {
  const groups = [
    ...(recent.length ? [{ name: '最近使用', items: recent.map(emoji => [emoji, messagingEmojiNames.get(emoji) ?? emoji] as const) }] : []),
    ...messagingEmojiGroups
  ]
  return <>{groups.map(({ name, items }) => <section key={name} className="im-emoji-section" aria-label={name}>
    <div className="im-emoji-heading">{name}</div>
    <div className="im-emoji-grid">
      {items.map(([emoji, label]) => <button key={emoji} type="button" aria-label={`${emoji} ${label}`} title={label}
        disabled={disabled} onClick={() => select(emoji)}>{emoji}</button>)}
    </div>
  </section>)}</>
}
