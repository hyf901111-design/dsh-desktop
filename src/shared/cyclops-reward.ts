// A capped refill can be smaller than the prize tier, including for a full refill.
export function quotaGainLabel(percent: number): string {
  if (percent > 0 && percent < 0.01) return '<0.01%'
  if (percent > 99.99 && percent < 100) return '>99.99%'
  return Number(percent.toFixed(2)) + '%'
}

export function chestNotificationMessage({ restored, restoredPercent, percent }: Record<string, unknown>): string {
  const rule = '《独眼巨人之窟》和《塞壬之歌》共用宝箱冷却时间。可随时继续游玩。距本次通关满 5 小时后，再次获胜即可开启下一个宝箱。'
  if (restored === 0) return (percent ? '5 小时额度已满，本次未增加额度。' : '本次未增加 5 小时额度。') + rule
  if (typeof restoredPercent === 'number' && restoredPercent > 0 && restoredPercent <= 100)
    return `已补充 5 小时额度的 ${quotaGainLabel(restoredPercent)}。` + rule
  // Old receipts record the tier but not the quota limit at the time of the claim.
  if (percent === 100) return '5 小时额度已补满。' + rule
  if (typeof percent === 'number' && percent > 0 && percent < 100)
    return `5 小时额度已补充（${quotaGainLabel(percent)} 奖励）。` + rule
  return '5 小时额度已补充。' + rule
}
