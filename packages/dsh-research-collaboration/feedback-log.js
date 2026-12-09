export const MAX_FEEDBACK_LOG_BYTES = 24 * 1024

export function isFeedbackLog(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= MAX_FEEDBACK_LOG_BYTES &&
    !/[\x00-\x08\x0b-\x1f\x7f]/u.test(value) && !!value.trim() &&
    new TextEncoder().encode(value).byteLength <= MAX_FEEDBACK_LOG_BYTES
}
