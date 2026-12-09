export function chinaMarketWindow(now, calendarDays = 10) {
  const values = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(now).filter(part => part.type !== 'literal').map(part => [part.type, part.value]))
  const end = `${values.year}${values.month}${values.day}`
  const start = new Date(Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day) - calendarDays))
  return { start: start.toISOString().slice(0, 10).replaceAll('-', ''), end }
}
