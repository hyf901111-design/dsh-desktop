export const interruptedTaskContinueText = Object.freeze({
  zh: '请从上次中断的地方继续。先核对已有结果和已执行的操作，再完成剩余工作。',
  en: 'Continue from the interruption. Check the existing results and actions already taken, then finish the remaining work.'
})
const continueMessages = new Set([...Object.values(interruptedTaskContinueText), interruptedTaskContinueText.zh.slice(1)])
export const isInterruptedTaskContinueText = text => continueMessages.has(text)
