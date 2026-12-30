import { expandLiveWorkbenchPreset } from './live-workbench-presets.js';
import { fixedPublicHistory } from './workbench-data-profiles.js';

// Refresh intent comes from task instructions or a direct human request. Quoted
// examples and fetched documents must not silently change the saved frequency.
const prose = text => typeof text === 'string'
  ? text.replace(/```[\s\S]*?```/gu, '').replace(/^\s*>.*$/gmu, '')
  : '';
const instructions = text => prose(text).replace(/[“「][^”」]*[”」]/gu, '');
const manualDirective = '宿主刷新设置：仅手动刷新（intervalMinutes=0）；首次取数正常执行，之后由用户手动触发。';

const snapshotDirective = '宿主刷新设置：保留本次真实取数的固定快照（intervalMinutes=0），无需自动刷新。';
const disabledDirective = '宿主刷新设置：不启用自动刷新（intervalMinutes=0），保留首次真实取数结果。';

// A pause keeps the existing source available on demand. Neither a
// question about the button nor a request to leave it running is a pause.
function pausesRefresh(request) {
  return request.split(/[。；;，,\n]/u).some(clause =>
    !/[?？]|(?:别|不|不要|不用|不需要|无需|禁止|请勿|不必)\s*(?:再|先|去)?暂停|\b(?:never|do not|don['’]t|without)\s+pause/iu.test(clause) &&
    /暂停\s*(?:自动|定时)?(?:刷新|更新)|\bpause(?:d)? (?:automatic )?(?:refresh|updates?)\b/iu.test(clause));
}

// Automatic polling, re-fetch on demand and keeping a dated result are
// independent requirements. A disabled timer alone does not require a
// second, replayable connector on a card calculated from observed data.
function refreshSetting(text) {
  const interval = requestedComponentRefreshInterval(text);
  if (interval === undefined) return undefined;
  if (interval > 0) return {interval,directive:`宿主刷新设置：每${interval}分钟自动刷新（intervalMinutes=${interval}）。`};
  const request = instructions(text);
  const fixed = /(?:固定|静态)快照|(?:数据|历史|时间)?区间(?:已(?:经)?)?固定|固定(?:的)?(?:历史|时间|数据)区间|只(?:查|看|取)(?:这|本)?一次/u.test(request);
  const forbidManual = /(?:不要|不用|无需|不必|禁止|不需要|不允许|不许|不得|禁用|关闭)\s*(?:再)?手动|\b(?:no|never|without|disable|do not|don['’]t)\s+manual\b/iu.test(request);
  const manual = !forbidManual && (pausesRefresh(request) ||
    /手动(?:刷新|更新|重新取数|取数|拉取)|(?:仅|只)\s*(?:允许|支持|使用|需要|能)?\s*手动|\bmanual[- ](?:only|refresh|update)\b/iu.test(request));
  return {interval,directive:fixed ? snapshotDirective : manual ? manualDirective : disabledDirective};
}

// A standalone choice applies to one card. Mentions in a question,
// descriptions of a refresh button or a retained copy are not a schedule.
const snapshotChoice = request => !/[?？]/u.test(request) &&
  /(?:^|[，,。；;！!\n])\s*(?:请|就)?(?:只|仅)?(?:用|采用|使用)?(?:固定快照|静态快照|手动刷新)(?:即可|就好|吧)?\s*(?=$|[，,。；;！!\n])/u.test(request);

// An explicit pull is a refresh even when the user omits 取. Keep
// observation granularity (“每小时的雨量”), actions like “拉一次货” and
// general reading habits distinct from a request to fetch new records.
export function normalizeDataPulls(text) {
  return text.replace(/(每隔?\s*(?:\d+|[半一二两三四五六七八九十]+)?\s*个?(?:分钟|小时|天|日))\s*(?:自动|定时)?(?:再|重新)?(?:取数(?:一[次遍回])?|(?:拉取?|抓取?|取|获取|同步)一[次遍回](?=\s*(?:$|[,，。；;!！]|(?:最新|新一批)?[^，,。；;!！?\n]{0,18}(?:数据|目录|记录|报价|预报|汇率|行情|读数|列表|结果|指标))))/gu,
    (phrase,period,index)=>{
      if(/(?:不必|不要|不用|不想|无需|禁止|拒绝|取消|不需要|避免|不允许)\s*$/u.test(text.slice(0,index)))return phrase
      const interval=period.replace(/\s+/gu,'').replace(/^每隔?/u,'每').replace('个','').replace(/日$/u,'天')
      return interval+'刷新'
    })
}

export function requestedComponentRefreshInterval(text) {
  const request = normalizeDataPulls(instructions(text));
  if ([manualDirective,snapshotDirective,disabledDirective].some(directive=>request.includes(directive))) return 0;
  const hostInterval = /宿主刷新设置：每\d+分钟自动刷新（intervalMinutes=(\d+)）/u.exec(request)?.[1];
  if (hostInterval !== undefined) return Number(hostInterval);
  if (/(?:不要|不用|不需要)\s*(?:仅|只)\s*手动/u.test(request)) return undefined;
  const manual = pausesRefresh(request) || /(?:仅|只)\s*(?:允许|支持|使用|需要|能)?\s*手动(?:刷新|更新)?|(?:不要|不用|不需要|关闭|禁用)\s*自动(?:刷新|更新)|停用\s*(?:自动|定时)?(?:刷新|更新)|\b(?:manual[- ]only|manual refresh only|no automatic refresh)\b/iu.test(request);
  const matches = [...request.matchAll(/(?<![\d.])(?:(?:每|间隔)\s*)?(\d{1,6})\s*(秒|分钟|分|小时|天)\s*(?:自动)?(?:刷新|更新)|每\s*(分钟|小时|天)\s*(?:自动)?(?:刷新|更新)/gu)]
    .filter(match => !/(?:不要|不用|不需要|不必|无需|禁止|避免|取消)\s*$/u.test(request.slice(Math.max(0,match.index-12),match.index)));
  const snapshot = snapshotChoice(request);
  if (snapshot && /(?:每(?:隔)?\s*(?:\d+|[半一二两三四五六七八九十]+)?\s*个?(?:分钟|小时|天|日|周|月)|半个?小时|定期|定时)\s*(?:都)?(?:要|需要)?(?:自动|定时)?(?:刷新|更新|抓取|检查)/u.test(request)) return undefined;
  if (manual || snapshot) {
    const otherAutomatic = /每\s*\d+\s*(?:分(?:钟)?|小时|天)[^。；\n]*?(?:刷新|更新)|\bevery\s+\d+\s+(?:minutes?|hours?)\b/iu.test(request);
    return matches.length || otherAutomatic ? undefined : 0;
  }
  const minuteUnits = {分:1,分钟:1,小时:60,天:1440};
  const intervals = new Set(matches.map(([,number,unit,singular]) => {
    if (singular) return minuteUnits[singular];
    return unit==='秒' ? Number(number)/60 : Number(number)*minuteUnits[unit];
  }));
  const [interval] = intervals;
  return intervals.size===1 && Number.isInteger(interval) && interval>0 && interval<=10080 ? interval : undefined;
}

function configureRefresh(panel, {interval,directive}) {
  const native = {refreshMinutes:interval,refreshEnabled:interval>0};
  // A refresh directive cannot stand in for a missing generation task.
  // Use the same title fallback as the compiler for already supplied data.
  const supplied = panel.content || panel.artifact || panel.view || panel.publicData || panel.library;
  const prompt = panel.prompt === undefined && supplied
    ? panel.title ?? panel.artifact?.title ?? panel.content?.title : panel.prompt;
  return { ...panel,
    ...(panel.publicData ? { publicData:{...panel.publicData,intervalMinutes:interval}, ...(Object.hasOwn(panel,'intervalMinutes')?{intervalMinutes:interval}:{}) } : {}),
    ...(panel.profile!==undefined&&panel.requests!==undefined ? {intervalMinutes:interval} : {}),
    ...(panel.library?.id&&panel.library.id!=='builtin-calendar' ? {library:{...panel.library,options:{...panel.library.options,...native}}} : {}),
    ...(panel.artifact?.type==='financial-widget' ? {artifact:{...panel.artifact,...native}} : {}),
    ...(typeof prompt === 'string' && prompt.trim() ? {prompt:prompt.endsWith('\n'+directive)?prompt:`${prompt}\n${directive}`} : {}),
  };
}

export function preserveWorkbenchRefreshPreference(args, humanText) {
  args = expandLiveWorkbenchPreset(args);
  if (!args || args.dataMode === 'simulated' || !Array.isArray(args.panels)) return args;
  const request = prose(humanText);
  const named = [...request.matchAll(/[“「]([^”」\n]+)[”」]/gu)].flatMap(match=>{
    const indexes=args.panels.flatMap((panel,i)=>{
      const title=panel?.title;
      return typeof title==='string'&&
        (title===match[1]||title.startsWith(match[1])&&/^[（(:：·\s]/u.test(title.slice(match[1].length)))?[i]:[];
    });
    return indexes.length===1?[{index:indexes[0],start:match.index,end:match.index+match[0].length}]:[];
  });
  const global= named.length ? request.slice(0,named[0].start) : request;
  const general=refreshSetting(global);
  // A request naming one card's setting is scoped. Each panel's own instruction
  // handles mixed settings; an explicit whole-board instruction may apply to all.
  const scoped= args.panels.length>1 && /第一|第二|第[一二三四五六七八九十\d]+(?:张|个)|其中|这张|这一个/u.test(global)
      && !/(?:全部|所有|每张|每个|整个工作台|所有组件).{0,16}(?:仅|只|不要|不用|关闭|禁用|每|自动)/u.test(global);
  const settings=new Map();
  named.forEach(({index,end},i)=>{
    const local=refreshSetting(request.slice(end,named[i+1]?.start));
    if(local!==undefined)settings.set(index,local);
  });
  // A local snapshot and an unrelated live panel can coexist. Do not
  // apply the same implicit choice to every panel in the workbench.
  const localSnapshot = args.panels.length > 1 && general?.interval === 0 && snapshotChoice(instructions(global)) &&
    !/(?:全部|所有|每张|每个|整个工作台|所有组件|两张|两幅|两个)(?:组件|卡片|图表?|看板)?[，,。；;\s]*(?:请|就)?(?:只|仅)?(?:用|采用|使用)?(?:固定快照|静态快照|手动刷新)/u.test(global);
  if((scoped||localSnapshot||general===undefined)&&!settings.size)return args;
  return {...args,panels:args.panels.map((panel,index)=>{
    // A board-wide cadence must not turn a closed period into a rolling feed.
    if(fixedPublicHistory(panel)&&!settings.has(index))return panel;
    const setting=settings.get(index)??(scoped||localSnapshot?undefined:general);
    return setting===undefined?panel:configureRefresh(panel,setting);
  })};
}
