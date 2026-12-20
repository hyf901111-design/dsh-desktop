
import { createCanvasActionController } from '../../packages/dsh-research-task-runtime/canvas-actions.js'

// The test owns only the renderer's data and persistence boundary. The
// catalog, protocol, revision checks, receipts and undo are the client's.
export function boardFixture(){
  const item=(id:string,title:string,x:number,y:number,width:number,height:number)=>({
    id,title,x,y,width,height,kind:'generated-container',excerpt:'原始内容'+id
  })
  let state={
    files:[],selection:{selectedNodeIds:['b'],orderedFileIds:[] as string[]},
    artifacts:[
      item('d','本周汇总',840,320,260,180),
      item('b','退货原因',460,10,320,240),
      item('c','上周汇总',10,320,340,180),
      item('a','门店客流',10,10,380,260)
    ]
  }
  let saved:typeof state|undefined
  const t={
    writable:true, sync:true, calls:[] as {method:string;args:any}[],
    beforeCommit:undefined as undefined|(()=>void),
    available:true, field:'title',
    get state(){return state},
    async request(method:string,args:any){
      t.calls.push({method,args})
      return service[method as 'inspect'|'apply'|'undo'](args)
    }
  }
  const service=createCanvasActionController<typeof state>({
    snapshot:()=>state,canWrite:()=>t.writable,
    ready:()=>t.beforeCommit?.(),
    describe:()=>({[t.field]:{type:'string',maxLength:256},width:{type:'number',minimum:80,maximum:1600},height:{type:'number',minimum:80,maximum:1000}}),
    validate:item=>item,
    arrange:(next:typeof state)=>({artifacts:next.artifacts.map((n,i)=>({...n,x:20+i%2*470,y:20+Math.floor(i/2)*380}))}),
    commit:(next:typeof state)=>{saved=state;state=next},
    undo:()=>{if(!saved)return false;state=saved;saved=undefined;return true},
    flush:()=>{if(!t.sync)throw Error('未同步')}
  })
  return t
}
