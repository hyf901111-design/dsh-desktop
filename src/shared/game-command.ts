// Only literal, complete utterances can drive the foreground game. This
// vocabulary is deliberately separate from ordinary desktop instructions.
export type GameAction =
  | { kind:'keys'; keys:string[]; ms:number }
  | { kind:'start'|'skip'|'retry'|'pause'|'resume'|'attack'|'release' }
export type GameCommand = 'enter'|'leave'|'arrows'|'wasd'|GameAction[]

const duration = (s?:string) => s === '半' ? 500 : s === '一' || s === '1' ? 1000 :
  s === '两' || s === '二' || s === '2' ? 2000 : s ? 3000 : 0
const special = new Map<string,GameAction['kind']>([
  ['开始游戏','start'],['开始','start'],['跳过开场','skip'],['跳过动画','skip'],['重新开始','retry'],
  ['再来一局','retry'],['暂停游戏','pause'],['暂停','pause'],['继续游戏','resume'],['恢复游戏','resume'],
  ['发射','attack'],['射击','attack'],['攻击','attack'],['投石','attack'],['松开','release'],['停止移动','release'],
])
const wasd:Record<string,string> = {左:'A',右:'D',上:'W',下:'S',前:'W',后:'S'}
const arrows:Record<string,string> = {左:'Left',右:'Right',上:'Up',下:'Down',前:'Up',后:'Down'}

function gameStep(text:string, useArrows:boolean): GameAction | undefined {
  const kind = special.get(text)
  if (kind && kind!=='keys') return {kind}
  if (/^(跳|跳跃|跳一下|起跳|空格|空格键)$/u.test(text)) return {kind:'keys',keys:['Space'],ms:95}
  const key = /^(按住|按下|按一下|按|长按)([a-z]|空格|[上下左右](?:方向)?)(?:键)?(?:([一二三两半123])秒)?$/iu.exec(text)
  if (key) {
    const name = key[2]!
    const code = name==='空格' ? 'Space' : arrows[name] ?? name.toUpperCase()
    return {kind:'keys',keys:[code],ms:duration(key[3]) || (/按住|长按/u.test(key[1]!) ? 900 : 90)}
  }
  const move = /^(?:向|往|朝)?(左[上下前后]?|右[上下前后]?|[上下前后][左右]?)(?:方)?(?:走|跑|移动|移|进|退|转|边走)?(?:一下|一点|半步|([一二三两半123])秒)?$/u.exec(text)
  if (!move || text.length===1) return
  const directions=useArrows ? arrows : wasd
  return {kind:'keys',keys:[...move[1]!].map(d=>directions[d]!),ms:duration(move[2]) || (/一点|半步/u.test(text) ? 170 : 460)}
}

export function gameCommand(raw:string,useArrows=false):GameCommand | undefined {
  if (!raw || raw.length>80 || /[\n\r]/.test(raw)) return
  const text=raw.normalize('NFKC').replace(/ +/g,'').replace(/[。!]$/u,'').replace(/^(?:请|帮我)/u,'')
  if (/^(进入|开启|打开|启用|切换到)游戏(控制|操控)?模式$/u.test(text)) return 'enter'
  if (/^(退出|关闭|结束|离开)游戏(控制|操控)?模式$/u.test(text)) return 'leave'
  if (/^(?:切换到|改用|用)方向键(?:移动)?$/u.test(text)) return 'arrows'
  if (/^(?:切换到|改用|用)wasd(?:移动)?$/iu.test(text)) return 'wasd'
  const steps=text.split(/,?(?:然后再?|接着|再(?!来一局))|[,、]/u)
  if (steps.length>4) return
  const actions:GameAction[]=[]
  for (const part of steps) {
    const action=gameStep(part,useArrows)
    if (!action) return
    actions.push(action)
  }
  return actions
}
