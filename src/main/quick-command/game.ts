import { gameCommand, type GameAction } from '../../shared/game-command'
import { stopCommand } from './utterance'

export type GameTarget = {
  title:string
  current():boolean
  send(action:GameAction):boolean
  close():void
}

// One explicit foreground binding per listening session. A new instruction
// replaces the old motion, never queues behind planning or a previous hold.
export class GameControls {
  private target?:GameTarget
  private step?:ReturnType<typeof setTimeout>
  private watch?:ReturnType<typeof setInterval>
  private arrows=false
  private last=0
  constructor(private bind:()=>GameTarget|undefined,private notice:(message:string)=>void) {}

  get active() { return !!this.target }

  recognizes(text:string) {
    const parsed=gameCommand(text)
    return this.active ? !!parsed : parsed==='enter' || parsed==='leave'
  }

  release() {
    clearTimeout(this.step)
    this.target?.send({kind:'release'})
  }

  close() {
    clearInterval(this.watch)
    this.release()
    this.target?.close()
    this.target=undefined
    this.arrows=false
  }

  private lost() {
    this.close()
    this.notice('游戏控制已退出')
  }

  handle(text:string) {
    const command=gameCommand(text,this.arrows)
    if (command==='leave') {
      this.close()
      return '已退出游戏模式'
    }
    if (command==='enter') {
      this.close()
      const target=this.bind()
      if (!target) return '请先聚焦游戏画面，再开启游戏模式'
      this.last=Date.now()
      this.target=target
      this.watch=setInterval(()=>{
        if (!target.current() || Date.now()-this.last>60_000) this.lost()
      },150)
      return '游戏模式 · '+target.title
    }
    const target=this.target
    if (!target) return
    if (!target.current()) {
      this.close()
      return '已切换窗口，游戏控制已退出'
    }
    if (stopCommand(text) && !command) {
      this.release()
      return '游戏操作已停止'
    }
    if (!command) return '游戏模式 · 未匹配操作'
    this.last=Date.now()
    this.release()
    if (command==='arrows' || command==='wasd') {
      this.arrows=command==='arrows'
      return this.arrows ? '游戏模式 · 方向键' : '游戏模式 · WASD'
    }
    const run=(index:number):boolean=>{
      const item=command[index]
      if (!item || this.target!==target) return false
      if (!target.current() || !target.send(item)) return false
      const ms=item.kind==='keys' ? item.ms : item.kind==='attack' ? 520 : 100
      if (index+1<command.length) this.step=setTimeout(()=>{
        if (!run(index+1) && this.target===target) this.lost()
      },ms+25)
      return true
    }
    if (!run(0)) return '游戏未接收该动作'
    return '游戏模式 · '+text
  }
}
