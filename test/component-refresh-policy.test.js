import { it, expect, vi } from 'vitest';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { requestedComponentRefreshInterval, preserveWorkbenchRefreshPreference } from '../packages/dsh-research-task-runtime/component-refresh-policy.js';
import { registerWorkbench } from '../packages/dsh-research-task-runtime/workbench.js';

it('preserves the two USGS schedules when only one map calls for a frozen copy', async () => {
  const {planningBindings} = await import('../packages/dsh-research-task-runtime/workbench-bindings.js');
  const [fixed] = planningBindings('做个工作台，最近一周全球 4.5 级及以上地震分布，USGS，标在地图上，能点震中看详情。用固定快照。').views;
  const [live] = planningBindings('做个看板，USGS 最近 3 天全球 4.5 级以上地震，按深度筛选，地图上点震中查看发生时间和深度，每30分钟更新一次。').views;
  const policy = raw => preserveWorkbenchRefreshPreference({panels:[fixed,live]},raw).panels.map(p => p.publicData.intervalMinutes);
  for (const raw of ['上面那张要看地震详情，固定快照。下面一张每30分钟更新。','上图显示所有记录，手动刷新。下图保留原设置。'])
    expect(policy(raw),raw).toEqual([0,30]);
  expect(policy('两张图，固定快照。')).toEqual([0,0]);
  expect(preserveWorkbenchRefreshPreference({panels:[live]},'手动刷新。').panels[0].publicData.intervalMinutes).toBe(0);
});

it('applies a standalone snapshot choice only when it is a refresh instruction', () => {
  for (const raw of ['地图联动。用固定快照。','最近一周，手动刷新。','只用静态快照','固定快照即可。','过去24小时的每小时气温，手动刷新。'])
    expect(requestedComponentRefreshInterval(raw),raw).toBe(0);
  for (const raw of ['地图上有“固定快照”。','看一下，手动刷新？','可以手动刷新。','不需要手动刷新。',
    '保留固定快照的说明。','固定快照。另一个每30分钟更新。','手动刷新。每隔半小时更新一次。','手动刷新。每天都要更新。','固定快照。每三十分钟自动更新。'])
    expect(requestedComponentRefreshInterval(raw),raw).toBeUndefined();
  expect(requestedComponentRefreshInterval('不要固定快照，每30分钟更新。')).toBe(30);
});

it.runIf(process.env.EWORK_VERIFY_HISTORY_REFRESH)('does not turn an observed World Bank calculation into a second on-demand source', async()=>{
  const {request,sequence}=JSON.parse(await readFile(process.env.EWORK_VERIFY_HISTORY_REFRESH,'utf8'))
  const {expandWorkbenchBindings}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
  const {workbenchPanelPrompt,workbenchPanelIntent,validateWorkbench}=await import('../packages/dsh-research-task-runtime/workbench-plan.js')
  const {workbenchSourcePolicy}=await import('../packages/dsh-research-task-runtime/workbench-source-policy.js')
  const {componentBindingRequested}=await import('../packages/dsh-research-task-runtime/component-source-binding.js')
  const args=sequence.find(s=>s.name==='research_workbench_create').arguments
  const expanded=expandWorkbenchBindings({...args,originalRequest:request,requestId:'wdi-real-replay'},request)
  const input=preserveWorkbenchRefreshPreference(expanded,request)
  const plan=validateWorkbench(input,{recoverPreparedArtifacts:true})
  const [calculation,...annual]=plan.panels
  expect(calculation.type).toBe('markdown')
  expect(annual.map(p=>p.publicData.intervalMinutes)).toEqual([0,0,0])
  const intent=workbenchPanelIntent(workbenchPanelPrompt(plan,calculation))
  const policy=workbenchSourcePolicy(request,calculation)
  expect(intent).toContain('固定快照')
  expect(requestedComponentRefreshInterval(intent)).toBe(0)
  expect(componentBindingRequested(intent)).toBe(false)
  expect(componentBindingRequested(policy.preferenceRequest)).toBe(false)
  expect(preserveWorkbenchRefreshPreference(input,request)).toEqual(input)
  for(const [setting,refresh] of [['只用静态快照。',false],['不用自动刷新。',false],['不需要自动刷新，但需要手动更新。',true],
    ['只手动刷新。',true],['只看一次，不要自动刷新，不要手动刷新。',false],['manual refresh only',true],['no automatic refresh',false]]){
    const card=preserveWorkbenchRefreshPreference({panels:[expanded.panels[0]]},setting).panels[0]
    expect(requestedComponentRefreshInterval(card.prompt),setting).toBe(0)
    expect(componentBindingRequested(card.prompt),setting).toBe(refresh)
  }
  const scoped='「'+expanded.panels[0].title+'」固定快照。「'+expanded.panels[1].title+'」仅手动刷新。'
  const [frozen,manual]=preserveWorkbenchRefreshPreference(expanded,scoped).panels
  expect(componentBindingRequested(frozen.prompt)).toBe(false)
  expect(requestedComponentRefreshInterval(frozen.prompt)).toBe(0)
  expect(componentBindingRequested(manual.prompt)).toBe(true)
  expect(requestedComponentRefreshInterval(manual.prompt)).toBe(0)
})

it('recognizes explicit manual intent without treating quoted examples or mixed frequencies as global settings', () => {
  for (const text of ['设置仅手动刷新，失败保留旧数据', '不要自动更新', 'manual refresh only'])
    expect(requestedComponentRefreshInterval(text)).toBe(0);
  for (const text of ['保持默认设置', '不要仅手动刷新', '> 示例：仅手动刷新', '```\n仅手动刷新\n```', '“仅手动刷新”是说明中的示例', '第一张仅手动刷新，第二张每5分钟更新'])
    expect(requestedComponentRefreshInterval(text)).toBeUndefined();
  const args = { dataMode:'source', panels:[{prompt:'获取行情'}, {prompt:'获取资讯'}] };
  expect(preserveWorkbenchRefreshPreference(args, '第一张仅手动刷新')).toBe(args);
  expect(preserveWorkbenchRefreshPreference(args, '全部仅手动刷新').panels.every(p => requestedComponentRefreshInterval(p.prompt) === 0)).toBe(true);
  expect(args.panels[0].prompt).toBe('获取行情');
});

it('distinguishes pausing the timer from discarding on-demand refresh', async () => {
  const {componentBindingRequested} = await import('../packages/dsh-research-task-runtime/component-source-binding.js');
  const args = {panels:[{title:'外汇看板',prompt:'取汇率'}]};
  for (const [request, manual] of [
    ['暂停自动刷新。',true],['请先暂停定时更新',true],['pause automatic refresh',true],['pause updates',true],
    ['不要自动刷新',false],['停用自动更新',false],['暂停自动刷新，禁止手动刷新。',false],
    ['暂停自动刷新，不允许手动刷新。',false],['暂停自动刷新，只看一次。',false],
    ['暂停自动刷新，保留固定快照。',false],['pause automatic refresh, no manual refresh',false],
  ]) {
    const result=preserveWorkbenchRefreshPreference(args,request);
    const prompt=result.panels[0].prompt;
    expect(requestedComponentRefreshInterval(prompt),request).toBe(0);
    expect(componentBindingRequested(prompt),request).toBe(manual);
    expect(preserveWorkbenchRefreshPreference(result,request)).toEqual(result);
  }
  for (const text of ['请不要暂停自动刷新','暂停自动刷新吗？','“暂停自动刷新”是示例','> 暂停定时更新','do not pause automatic refresh']) {
    expect(preserveWorkbenchRefreshPreference(args,text),text).toBe(args);
  }
  const other={title:'能源看板',prompt:'取能源数据'};
  const scoped=preserveWorkbenchRefreshPreference({panels:[...args.panels,other]},'「外汇看板」暂停自动刷新。');
  expect(componentBindingRequested(scoped.panels[0].prompt)).toBe(true);
  expect(scoped.panels[1]).toBe(other);
});

it('carries the direct human manual setting through a planner omission and an idempotent retry', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sherlock-refresh-policy-'));
  let tool;
  const ctx = { agents:{get:()=>({})}, tools:{register:t=>{tool=t;return()=>{};}}, webServer:{register:()=>()=>{}} };
  const start = vi.fn(async request => ({taskId:request.canvasNodeId}));
  const path = join(dir, 'plans.json');
  const dispose = await registerWorkbench(ctx, {start}, {filePath:path,isTrustedRequest:()=>true,readJsonBody:async()=>({})});
  const session = {id:'parent',events:[{type:'user/message',data:{id:'manual-public-quote',source:{kind:'user'},content:[{type:'text',text:'创建一个指数概览工作台，设置仅手动刷新，失败保留旧数据。'}]}}]};
  const args = {title:'指数概览',dataMode:'source',panels:[{title:'指数概览',type:'market',size:'medium',prompt:'使用通联获取最近交易日行情，variant: metrics。默认每1分钟刷新。'}]};
  try {
    const first = await tool.execute(args, {agent:{session}});
    expect((await tool.execute(args, {agent:{session}})).planId).toBe(first.planId);
    expect(start).toHaveBeenCalledOnce();
    expect(requestedComponentRefreshInterval(start.mock.calls[0][0].prompt)).toBe(0);
    expect(JSON.parse(await readFile(path, 'utf8'))[0].input.panels[0].prompt).toContain('intervalMinutes=0');
    expect(args.panels[0].prompt).not.toContain('宿主刷新设置');
  } finally { await dispose(); await rm(dir,{recursive:true,force:true}); }
});

it('retains the authored interval per named native card when the plan uses the wrong unit',()=>{
 const args={panels:[
  {title:'盘中报价',prompt:'报价，每60分钟自动刷新',library:{id:'builtin-indices',options:{refreshMinutes:60,refreshEnabled:true}}},
  {title:'个股行情',prompt:'行情，每2分钟自动刷新',library:{id:'builtin-quote',options:{refreshMinutes:2,refreshEnabled:true}}},
 ]}
 const request='创建行情工作台。「盘中报价」60秒自动刷新，允许暂停；「个股行情」仅手动刷新。'
 const result=preserveWorkbenchRefreshPreference(args,request)
 expect(result.panels.map(p=>p.library.options)).toEqual([{refreshMinutes:1,refreshEnabled:true},{refreshMinutes:0,refreshEnabled:false}])
 expect(result.panels.map(p=>requestedComponentRefreshInterval(p.prompt))).toEqual([1,0])
 expect(preserveWorkbenchRefreshPreference(args,'引用“每60秒自动刷新”作为示例。')).toBe(args)
 expect(args.panels[0].library.options.refreshMinutes).toBe(60)
})
