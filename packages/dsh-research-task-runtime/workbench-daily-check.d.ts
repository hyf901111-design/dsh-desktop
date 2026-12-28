export type DailyCheck = Readonly<{time:string,zone:'local'|'Asia/Shanghai'|'UTC'}>
export function readDailyCheck(value:unknown): DailyCheck | undefined
export function componentCheckSchedule(row:unknown): {marketHours?:true,dailyCheck?:DailyCheck}
export function dailyRequest(raw:unknown): {check:DailyCheck,withoutTime:string} | undefined
export function dailyInstruction(raw:unknown): DailyCheck | undefined
export function dailyCheckFor(raw:unknown,source:unknown,count:number): DailyCheck | undefined
export function bindingDailyCheck(mapping:unknown,minutes:number): DailyCheck | undefined
export function dailyTarget(check:DailyCheck,now:number|Date,next?:boolean):number
