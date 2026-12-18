// A chest belongs to the account which won the voyage. Tap order, the draw,
// and the amount credited all come from the service. The standalone preview
// can animate a practice chest but cannot claim an account reward.
import { crests } from './crests.js'
import { treasure } from './treasure.js'

export function sharedClock(result) {
  if (result.pendingGame === 'cyclops') return 'Your chest awaits in Cave of the Cyclops.'
  const time = new Date(result.nextAt * 1000).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',second:'2-digit'})
  return 'Shared chest · Win after ' + time + '.'
}

export function island({ button, go, caption, request, reduce, sound, gainLabel, markSail, currentSail }) {
  const draw = treasure(button.querySelector('canvas'))
  let active
  const say = value => { if(caption.textContent!==value)caption.textContent=value }
  const label = text => button.setAttribute('aria-label',text)
  function reset() {
    active=undefined
    button.hidden=true
    go.disabled=false
  }
  function begin(action) {
    reset()
    const box=active={ taps:0,waiting:0,age:0,mark:-1,open:false,ready:false,elapsed:0 }
    if(!request)box.ready=true
    else send(box,action)
  }
  async function send(box,action) {
    box.busy=true
    const reply=await action().catch(()=>({error:{code:'OFFLINE'}}))
    if(box!==active)return
    box.busy=false
    if(reply.state==='chest'){
      box.id=reply.id
      if(reply.taps>box.taps){
        box.taps=reply.taps
        box.age=box.ready?0:1
        if(box.ready)sound(box.taps)
      }
      box.ready=true
      box.waiting=Math.min(box.waiting,3-box.taps)
      if(box.elapsed>=1.15)ready(box)
    }else if(reply.state==='opened'){
      box.receipt=reply
      box.taps=3;box.age=0;box.waiting=0
      box.ready=true
      button.disabled=true;go.disabled=true
      say('Opening…')
      label('Opening the island chest')
      sound(3)
    }else if(['OFFLINE','HOSTED_AI_BUSY','HOSTED_AI_UNAVAILABLE'].includes(reply.error?.code)){
      box.retry=action;box.waiting=0
      button.disabled=false;go.disabled=false
      label('Retry opening the chest')
      if(box.elapsed>=1.15)prompt(box)
    }else{
      box.message=reply.state==='cooldown'?sharedClock(reply):
        reply.error?.code==='LOGIN_REQUIRED'?'Sign in before sailing to earn a chest.':
        reply.error?.code==='CYCLOPS_EXPIRED'?'The chest has expired.':
        'This voyage was not eligible for a chest.'
      box.ready=false
      if(box.elapsed>=1.15)prompt(box)
    }
  }
  function ready(box) {
    button.hidden=false
    go.disabled=button.disabled=box.taps+box.waiting>=3
    const n=3-box.taps
    label('Open the island chest, '+n+(n===1?' seal left':' seals left'))
    say('Tap the chest · '+box.taps+' / 3')
  }
  function prompt(box) {
    if(box.message){
      button.hidden=true;go.disabled=false
      say(box.message)
    }else if(box.retry){
      button.hidden=false
      say('Connection lost · Tap to retry')
    }else if(!box.ready)say('Checking victory…')
    else if(box.taps<3)ready(box)
  }
  function advance(dt) {
    const box=active
    if(!box)return
    const was=box.elapsed
    box.elapsed+=dt
    if(box.elapsed<1.15)return
    if(was<1.15)prompt(box)
    if(box.message)return
    box.age+=dt
    if(box.waiting&&!box.busy&&(box.taps===0||box.age>=.3||reduce.matches)){
      box.waiting--
      if(request){
        const input={op:'tap',id:box.id,tap:box.taps+1}
        send(box,()=>request(input))
      }else{
        box.taps++;box.age=0;sound(box.taps)
        if(box.taps<3)ready(box)
        else {
          const other=crests.map((_,i)=>i).filter(i=>i!==currentSail())
          box.mark=other[Math.floor(Math.random()*other.length)]
          label('Opening the practice chest')
          say('Opening…')
        }
      }
    }
    if(box.taps===3){
      if(reduce.matches)box.age=2
      if(box.age>=.22&&!box.open){
        box.open=true
        if(!request)markSail(box.mark)
        label('Island chest opened')
        sound(4)
      }
      if(box.age>=1.12&&!box.finished){
        box.finished=true
        if(box.receipt){
          const r=box.receipt
          const amount=r.restored>0?'5-hour quota restored · '+gainLabel(r.restoredPercent):'5-hour quota already full.'
          say(amount+'\n'+sharedClock(r))
        }else if(!request)say(crests[box.mark][0]+' · Practice chest\nYour next sail bears this mark.')
        go.disabled=false
      }
    }
    if(!button.hidden)draw(box,box.elapsed,reduce.matches)
  }
  button.onclick=()=>{
    const box=active
    if(!box||button.hidden||button.disabled)return
    if(box.retry){
      const retry=box.retry;box.retry=undefined
      button.disabled=go.disabled=true
      say('Checking chest…')
      send(box,retry)
      return
    }
    if(!box.ready||box.taps===3)return
    box.waiting++
    if(box.taps+box.waiting+Number(!!box.busy)>=3)button.disabled=go.disabled=true
    advance(0)
  }
  return {begin,reset,advance,get state(){return active}}
}
