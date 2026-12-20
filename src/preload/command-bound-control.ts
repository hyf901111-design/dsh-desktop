import {
  interfaceFields,
  type ControlSelection,
  type InterfaceChange,
  type InterfaceField,
} from '../shared/command-interface'
import type { Anchor } from './command-referent'

type Choices = Partial<
  Record<InterfaceField, { node: HTMLElement; buttons?: HTMLElement[]; options: string[]; value: string }>
>

// Join the semantic control to the live, typed handle by node identity.
// Free text, document controls, keys, links and other buttons never match.
export function controlSetting(
  anchor: Anchor | undefined,
  handles: Choices,
  intent?: InterfaceChange,
): ControlSelection | undefined {
  if (!anchor || anchor.slot.area !== 'center') return
  for (const field of Object.keys(interfaceFields) as InterfaceField[]) {
    const handle = handles[field]
    if (
      !handle ||
      !handle.options.includes(handle.value) ||
      handle.options.some((key) => !Object.hasOwn(interfaceFields[field], key))
    )
      continue
    const index = handle.buttons?.indexOf(anchor.node)
    if (index !== undefined) {
      if (index < 0 || anchor.slot.name !== field + '.' + handle.options[index]) continue
      // A tab licenses only itself, not its neighbours.
      if (intent && intent.value !== handle.options[index]) return
    } else if (handle.node !== anchor.node || anchor.slot.name !== field) continue
    if (intent && (intent.field !== field || !handle.options.includes(intent.value))) return
    return { field, selected: handle.value, options: handle.options.slice() }
  }
}
