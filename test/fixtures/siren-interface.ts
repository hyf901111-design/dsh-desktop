import { ScheduledTaskView } from '../../src/preload/scheduled/view'
import { IntegrationView } from '../../src/preload/integrations/view'
import type { IntegrationRow } from '../../src/shared/integration-ui'
import type { ScheduledTask } from '../../src/shared/scheduled-tasks'
import type { WorkspaceSurfaceHost } from '../../src/preload/workspace-surface-host'

// Use the real views, filter handlers and search results. No setup in a
// user's profile is needed and any persistent operation fails the test.
export function sampleViews(document:Document,host:WorkspaceSurfaceHost){
  const violations:string[]=[]
  async function deny():Promise<never>{
    violations.push('unexpected service mutation')
    throw Error('Unexpected operation')
  }
  const tasks:ScheduledTask[]=[
    ['东区晨报','paused',true],['夜间潮汐','paused',true],['西区晨报','enabled',false],
    ['展厅清点','completed',false],['校对排班','enabled',false],['供应商核验','paused',false]
  ].map(([title,state,component],i)=>({
    id:String(i),title:String(title),state:state as ScheduledTask['state'],workspaceId:'local',
    component:component?{sessionId:'fixture',nodeId:String(i),title:'组件',boardTitle:'看板'}:undefined,
    prompt:'internal task instructions',schedule:{frequency:'daily',time:'08:15',timezone:'Asia/Shanghai',weekday:1,date:''},
    notification:'never',nextRun:Date.now()+36e5,createdAt:Date.now(),runs:[]
  }))
  const rows:IntegrationRow[]=[
    ['地图检索','plugins',true],['日历桥接','plugins',false],['会议记录','plugins',true],
    ['产品目录','apps',true],['报表工具','mcp',true],['档案工具','mcp',false],
    ['中英翻译','skills',true],['手册排版','skills',true],['图文排版','skills',false],['播客剪辑','skills',true]
  ].map(([name,tab,enabled],i)=>({
    id:'sample-'+i,name:String(name),tab:tab as IntegrationRow['tab'],enabled:!!enabled,
    kind:tab==='skills'?'skill':tab==='plugins'?'plugin':'connection',
    status:enabled?'已启用':'未启用',source:'个人',revision:1,removable:true,description:'internal plugin instructions'
  }))
  const tasksView=new ScheduledTaskView(document,{list:async()=>tasks,workspaces:async()=>[],save:deny,action:deny},host)
  tasksView.mount()
  const integrations=new IntegrationView(document,{
    async request(command){
      if(command.type==='snapshot')return {type:'snapshot',snapshot:{revision:1,rows}}
      return deny()
    }
  },host)
  return {tasksView,integrations,violations}
}
