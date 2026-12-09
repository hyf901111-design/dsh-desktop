export const appFactoryTurnMarker = /\n<odyssey-app-turn id="([a-f0-9-]{36})"\/>$/u

export function appFactoryTurnId(message) {
  for (const block of message?.content ?? []) {
    const id = block.type === 'text' && appFactoryTurnMarker.exec(block.text)?.[1]
    if (id) return id
  }
}
