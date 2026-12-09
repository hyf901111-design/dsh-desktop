import type { MessagingAttachment } from '../../shared/messaging'

export function openMessagingAttachmentPreview(doc: Document, attachment: MessagingAttachment) {
  const Event = doc.defaultView?.CustomEvent
  return !!Event && !doc.dispatchEvent(new Event('sherlock:messaging-preview-file', {
    cancelable: true, detail: { id: attachment.id, name: attachment.name }
  }))
}
