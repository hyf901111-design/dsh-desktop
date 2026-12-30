import {admittedResearchTurn, completedResearchWebpages, missingWorkbenchReason} from './workbench-webpage-delivery.js'
import {workbenchRequestedStyle} from './workbench-request-style.js';
import {eventTrackingWorkbenchPanels,taskManagementWorkbenchPanels} from './workbench-layout.js';
import {WORKBENCH_COMPANY_LIBRARY_GUIDANCE,WORKBENCH_LIBRARY_GUIDANCE,WORKBENCH_LIBRARY_IDS,bindWorkbenchLibraryLinks,consolidateDailyNewsFeeds,includeFuturesInformationSources,workbenchLinksRequested} from './workbench-library.js';
import {workbenchExplicitScope,usesHumanSourceScope} from './workbench-explicit-scope.js';
import {workbenchSourcePolicy,workbenchObservedSourcesForPolicy} from './workbench-source-policy.js';
import {captureWorkbenchObservedSources} from './workbench-observed-sources.js';
import {workbenchTushareDirectory} from './workbench-source-progress.js';
import {compileObservedSourceView, observedWorkbenchSourceEntries, observedSourceViews, OBSERVED_SOURCE_GUIDANCE, OBSERVED_SOURCE_VIEW_SCHEMA, OBSERVED_SOURCES_TOOL} from './workbench-source-views.js';
import {observedFundClose,verifiedFundRecipe} from './workbench-fund-close.js';
import {prepareObservedWorkbenchRefresh,resolveObservedWorkbenchDatasets,workbenchReplayTools} from './workbench-observed-refresh.js';
import {assertPrivateResearchSession} from './board-runtime.js'
import {prepareWorkbenchWebpages, saveWorkbenchWebpages, WEBPAGE_SCHEMA} from './workbench-webpage.js'
import { createHash, randomUUID } from 'node:crypto';
import { canvasHumanRequest } from './canvas-task-routing.js';
import { workbenchCreationRequest, planningDataIntent, workbenchOfflineRequest, workbenchNeedsInlineBinding } from './workbench-execution-policy.js';
import { catalogueMapPlan, checkProjectComparison, expandWorkbenchBindings, liveFinancialPages, livePricePlan, normalizeBoundSourceHints } from './workbench-bindings.js';
import { omitEmptyJournalDuplicate } from './workbench-journals.js';
import {compositionSchema, panelComposition} from './workbench-composition.js';
import {workbenchRequestImages} from './workbench-image-evidence.js';
import {workbenchDocumentInputs,workbenchDocumentScope,workbenchDocumentCitationIssue,workbenchDocumentSourceUrlIssue,documentUncertaintyIssue,documentTableEntityCoverageIssue} from './workbench-document-evidence.js';
import {delimitedTableIntegrityIssue,resolveDelimitedDatasetReferences} from './delimited-evidence.js';
import {acceptArtifactOutput, rebuildsReading} from './artifact-output.js';
import {readTemplateModel} from './component-template-registry.js';
import {COMPONENT_CONTENT_GUIDANCE} from './component-content.js';
import {workbenchSourceText} from './workbench-prototype-evidence.js';
import {groupedScopeRestored} from './workbench-grouped-quantity.js';
import {workbenchReadingScopeRestored} from './workbench-panel-delivery.js';
import {resolveWorkbenchPrototypeTables} from './workbench-prototype-tables.js';
import {completeWordOrganizationPanels,completeWordReadingPanel,resolveWordDocumentGrids} from './workbench-word-grid.js';
import {matchesDatasetViewScope} from './dataset-view-runtime.js';
import { preserveWorkbenchRefreshPreference } from './component-refresh-policy.js';
import { readFile, writeFile, mkdir, rename } from 'node:fs/promises';
import { dirname } from 'node:path';
import { defineTool } from '@deepseek-ai/dsh-tools';
export const WORKBENCH_PATH = '/sherlock/research-workbenches/list';
import {validateWorkbench, layoutWorkbench, workbenchPanelPrompt, workbenchQuantityDeclarations, workbenchQuoteSourceRequests, workbenchScopeDeficits, MAX_WORKBENCH_PANELS, WORKBENCH_PANEL_TYPES as types} from './workbench-plan.js';
import {preparedReleaseCohortIssue} from './observed-dated-feed.js';
import {SIMULATED_WORKBENCH_PRESETS} from './simulated-workbench-presets.js';
import {LIVE_WORKBENCH_PRESETS} from './live-workbench-presets.js';
import {generateSimulatedPanel} from './simulated-workbench-generator.js';
import {marketVariant} from './workbench-design-contract.js';
import { PUBLIC_DATA_PROFILES } from './workbench-public-data.js';
import { dailyCheckFor } from './workbench-daily-check.js';
import {expiredPublicRequest,retainPublicResults,savedPublicResult} from './workbench-public-retention.js';
import {DATASET_HIERARCHY_SCHEMA,DATASET_VIEW_GUIDANCE,DATASET_VIEW_SCHEMA,WORKBENCH_DATASETS_SCHEMA,assertWorkbenchViewSources} from './dataset-view-contract.js';
import {acquireFundComparison,fundComparisonArtifacts,fundComparisonCount,fundComparisonReader,includeFundComparisonOverview,prepareFundComparisonPanel} from './workbench-fund-comparison.js';
export {validateWorkbench, layoutWorkbench, PANEL_SIZES} from './workbench-plan.js';
function capturePlanningSources(ctx,exec,session,human,onRejected) {
    const schemas = ctx.tools.schemas?.(exec.agent)??[];
    const tushareDirectory = workbenchTushareDirectory(ctx.tools,exec.agent,schemas);
    return { observed: captureWorkbenchObservedSources({ session, messageId:human.messageId,
        resumedFromMessageId:human.resumedFromMessageId, priorResumeIds:human.priorResumeIds,
        schemas, tushareDirectory, onRejected }), tushareDirectory, schemas };
}
const publicDataRequestsSchema = { type: 'array', items: { type: 'object', additionalProperties: false, properties: {
    source: { type: 'string', required: true, enum: [...new Set(Object.values(PUBLIC_DATA_PROFILES).flatMap(profile=>profile.sources))] },
    parameters_json: { type: 'string', required: true, description: '原来源参数JSON字符串。腾讯报价symbols数组每请求1–12个，超限分面板；例如 {"symbols":["sh510300"]}。Kraken pair:XBTUSD或ETHUSD，分钟图interval:1,limit:60；腾讯历史symbol:sh510300,limit:20（日线）；新浪limit:12。证券交易所必须确认，不猜后缀。' }
} } };
const refreshReceipt = () => ({refreshStatus:'unverified',refreshGuidance:'刷新配置待确认；以实际绑定及成功刷新状态为准，不能由计划承诺自动刷新已生效。'});
const preparedWorkbench = input => input.dataMode === 'simulated' && input.generationMode !== 'deferred' || input.panels.every(p => p.artifact);
const incompleteWorkbench=plan=>plan.sharedComparisonError||plan.scopeDeficits?.length||plan.panels.some(panel=>panel.deliveryStatus==='partial'||panel.error);
const partialDelivery=task=>task.deliveryStatus==='partial'?{deliveryStatus:'partial',recoveryMode:task.recoveryMode,unmetRequirements:task.unmetRequirements}:undefined;
const startupFailure = '面板任务未能启动，请重试。';
const interruptedStartup = '任务启动时中断，请重试。';

function panelForCanvas(plan, {artifact, ...panel}, runtime) {
    if (!panel.taskId) return !plan.ready && !panel.error ? {...panel, pending:true} : panel;
    if (plan.dataMode === 'simulated' || panel.prepared) {
        try {
            const task = runtime.inspect({parentSessionId:plan.parentSessionId, taskId:panel.taskId, afterSeq:0});
            const delivery = partialDelivery(task);
            return {...panel, preparedOutput:task.finalOutput, ...(delivery ? {preparedDelivery:delivery} : {})};
        } catch (error) {
            if (error.code !== 'TASK_NOT_FOUND') throw error;
        }
        // Prepared plans outlive the bounded task history. Rebuild the saved
        // snapshot through the same validator as initial delivery, without a job.
        if (artifact) {
            try {
                const output = runtime.prepareArtifact(artifact);
                if (output) {
                    const delivery = partialDelivery(panel);
                    return {...panel, preparedOutput:output, ...(delivery ? {preparedDelivery:delivery} : {})};
                }
            } catch { /* An obsolete snapshot can fail current validation. */ }
        }
    } else if (!runtime.tasks || runtime.tasks.has(panel.taskId)) {
        return panel;
    } else {
        const retained=savedPublicResult(plan,panel);
        if(retained)return {...panel,...retained};
    }
    const {taskId, ...expired} = panel;
    return {...expired, error:'组件任务记录已过期，请重试。'};
}

// An older desktop could acknowledge a plan stored only under a transient
// loopback origin. Offer its saved output separately from pending deliveries.
// Never guess between plans, re-run a task or cross a canvas/session boundary.
export function recoverableWorkbench(plans, sessionId, tasks, now=Date.now()) {
    const owned=plans.filter(p=>(p.canvasSessionId??p.parentSessionId)===sessionId);
    if(owned.length!==1)return;
    const plan=owned[0];
    if(plan.canvasSessionId||plan.parentSessionId!==sessionId||plan.applied!==true||plan.ready!==true||
        !Number.isSafeInteger(plan.createdAt)||plan.createdAt>now||now-plan.createdAt>30*86400000||
        !Array.isArray(plan.panels)||!plan.panels.length||plan.panels.length>30)return;
    const ids=new Set();
    for(const panel of plan.panels){
        const task=tasks?.get(panel.taskId);
        if(ids.has(panel.nodeId))return;
        if(task ? task.parentSessionId!==sessionId||task.canvasNodeId!==panel.nodeId||
            task.state!=='completed'||!task.finalOutput : !savedPublicResult(plan,panel))return;
        ids.add(panel.nodeId);
    }
    return plan;
}

// A table or narrated chart may already be saved without its reading.
// Only send inert view settings plus a digest of the expected result. Never
// stream the original HTML again or replace newer quotes on a mounted board.
export function archivedTableReadings(plan,tasks) {
    const readings=[];
    for(const {nodeId,taskId} of plan.panels){
        const task=tasks.get(taskId);
        if(task?.parentSessionId!==plan.parentSessionId||task.canvasNodeId!==nodeId||task.state!=='completed')continue;
        try {
            const spec=JSON.parse(task.finalOutput);
            if(spec?.type!=='html'||!rebuildsReading(spec))continue;
            const {reading}=readTemplateModel(spec);
            if(!reading)continue;
            const legacySha256=task.legacyReadingReceipt?.sha256;
            readings.push({nodeId,taskId,title:spec.title,reading,sha256:createHash('sha256').update(spec.html).digest('hex'),
                ...(legacySha256?{legacySha256}:{})});
        } catch { /* Artifacts without a retained model are left alone. */ }
    }
    return {id:plan.id,readings};
}

function canvasDelivery(p,runtime) {
    const style=workbenchRequestedStyle(p.originalRequest);
    return {id:p.id,title:p.title,createdAt:p.createdAt,ready:p.ready,
        ...(style?{requestedStyle:style}:{}),...(p.tabs?{tabs:p.tabs}:{}),
        panels:p.panels.map(panel=>panelForCanvas(p,panel,runtime))};
}

function workbenchPlanReceipt(plan, preparedInput=plan) {
    let status = 'preparing';
    if (plan.ready) {
        const prepared = (plan.sharedComparisonPrepared || preparedWorkbench(preparedInput)) && plan.panels.every(panel=>panel.taskId&&!panel.error);
        status = incompleteWorkbench(plan) ? 'incomplete' : prepared ? 'prepared' : 'accepted';
    }
    return { ...refreshReceipt(), planId:plan.id, tabs:plan.tabs?.map(tab=>tab.name)??[], panels:plan.panels.map(panel=>panel.title),
        templateIds:templateIds(plan.panels), status, ...workbenchReceiptDetail(plan) };
}

function workbenchReceiptDetail(plan) {
    const scopeDetail = plan.sharedComparisonError || plan.scopeDeficits?.map(scopeDeficitText).join('\n');
    const failed = plan.panels.filter(panel=>panel.error).map(panel=>`「${panel.title}」${panel.error}`).join('\n');
    const partial = plan.panels.filter(panel=>panel.deliveryStatus==='partial' && !plan.scopeDeficits?.some(issue=>issue.panel===panel.title))
        .map(panel=>panel.unmetRequirements?.[0] && '「'+panel.title+'」'+panel.unmetRequirements[0]).filter(Boolean).join('\n');
    const detail = [scopeDetail, partial, failed, plan.sourceCaptureWarning].filter(Boolean).join('\n');
    return detail ? {detail} : {};
}
const scopeDeficitText = issue => issue.message ?? `「${issue.panel}」要求${issue.expected}${issue.unit}${issue.entity}，${issue.actual===null?'实际数量尚无法核验':`实际交付${issue.actual}，尚缺${issue.missing}`}。`;
function validateWorkbenchDelivery(value, options){
    try{return {input:validateWorkbench(value, options),scopeDeficits:[]};}
    catch(error){
        if(error?.code!=='WORKBENCH_SCOPE_INCOMPLETE'||!error.partialPlan||!Array.isArray(error.scopeDeficits)||!error.scopeDeficits.length)throw error;
        return {input:error.partialPlan,scopeDeficits:error.scopeDeficits};
    }
}
function prepareLegacySimulation(input, canDefer) {
    const original = input.originalRequest ?? '';
    const authoredValues = /[|｜]\s*[+-]?\d|[（(]\s*[+-]?\d+(?:\.\d+)?\s*[，,]\s*[+-]?\d+|(?<![\d-])[+−-]\d+(?:\.\d+)?\s*(?:[、，。；]|万元|亿元|%)/u.test(original) ||
        (original.match(/\d+(?:\.\d+)?\s*(?:万元|亿元|元|百分比|%|GWh|手)/giu)?.length??0)>=3;
    if (authoredValues) {
        const titles = input.panels.filter(panel=>!panel.artifact).map(panel=>panel.title).join('、');
        throw Error(`面板「${titles}」缺少用户提供的数据。保留本轮原始数值、符号、单位和来源，在对应 artifact 或 content 填写完整数据后重试。不要用固定模板样例替代用户记录。`);
    }
    let prepared, failure;
    try {
        prepared = validateWorkbenchDelivery({...input, generationMode:undefined,
            panels:input.panels.map(panel=>generateSimulatedPanel(panel,input.title))});
    } catch (error) { failure = error; }
    if (prepared && !prepared.scopeDeficits.length) return prepared;
    const requirements = [input.originalRequest, ...input.panels.map(panel=>panel.prompt)].filter(Boolean).join('\n');
    const quantityBearing = prepared?.scopeDeficits.length || workbenchQuantityDeclarations(requirements).length;
    if (quantityBearing && canDefer && input.originalRequest && input.panels.length === 1) {
        try { return validateWorkbenchDelivery({...input,generationMode:'deferred'}); }
        catch (error) { if (!prepared) throw error; }
    }
    if (quantityBearing && input.panels.length > 1 && !input.sharedDatasets && /一致|同一批|同一份|同一数据集|同一组|共用|共享|\bsame (?:records|dataset|cohort)\b/iu.test(requirements)) {
        const detail = prepared?.scopeDeficits.map(scopeDeficitText).join('\n');
        throw Error(['固定样例无法覆盖本工作台。请保持 dataMode:"simulated"，先准备同一份完整模拟记录集，再用 sharedDatasets 和 view 生成明细、统计及筛选；已有有效内容一并保留。',detail].filter(Boolean).join('\n'));
    }
    if (prepared) return prepared;
    throw failure;
}
function normalizePanelNotes(args) {
    if (!Array.isArray(args?.panels) || !args.panels.some(panel=>panel?.note!==undefined)) return args;
    return {...args,panels:args.panels.map(panel=>{
        if (panel?.note === undefined) return panel;
        const {note,...rest} = panel;
        if (typeof note !== 'string' || note.length > 2000) throw Error('面板附注必须为 2000 字以内的文字。');
        const prompt = rest.prompt ?? (rest.view ? rest.title : undefined);
        return typeof prompt === 'string' && note.trim()
            ? {...rest,prompt:`${prompt}\n> 补充说明（规划文字，以实际来源和正文为准）：${note.trim().replace(/\n/g, '\n> ')}`}
            : rest;
    })};
}
function useArtifactPanelTitles(args) {
    if (!Array.isArray(args?.panels)) return args;
    return {...args,panels:args.panels.map(panel=>{
        if (!panel || panel.title !== undefined) return panel;
        const title = panel.content?.title ?? panel.artifact?.title;
        if (typeof title !== 'string' || !title.trim()) throw Error('每张卡需要标题。填写 panel.title，或在已取得的内容中填写 content.title 或 artifact.title。');
        return {...panel,title};
    })};
}
const workbenchDraftHash = input => createHash('sha256').update(JSON.stringify(input)).digest('hex');
function recoverPreparedPanels(input, issues, {addGuidance = false} = {}) {
    const panels = input.panels.map(panel => {
        if (!issues.has(panel)) return panel;
        const {artifact, view, hierarchy, ...pending} = panel;
        if (addGuidance) {
            const issue = issues.get(panel);
            const remaining = 5000 - pending.prompt.length - 1;
            if (remaining > 0 && issue.length <= remaining) pending.prompt += '\n' + issue;
        }
        return view && panel.type==='view' ? {...pending, type:'table'} : pending;
    });
    const {sharedDatasets, sharedContext, ...plan} = input;
    // A view checks its full underlying dataset, including hidden records.
    // Only snapshots retained by verified views may reach the recovered plan.
    const used = new Set(panels.flatMap(panel => panel.view ? [panel.view.dataset] : []));
    const verifiedDatasets = sharedDatasets?.filter(dataset => used.has(dataset.id));
    return {...plan, panels, ...(verifiedDatasets?.length ? {sharedDatasets:verifiedDatasets} : {})};
}
const str = (v, max) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;
const templateIds = panels => panels.map(panel => panel.type==='financial-widget'?'financial-widget.'+panel.artifact?.widget:panel.type === 'market'
    ? `market.${panel.artifact?.variant ?? marketVariant(panel) ?? 'unspecified'}`
    : panel.type === 'chart' ? `chart.${panel.artifact?.variant ?? 'unspecified'}` : panel.type);
// Only a host-started, leased board child can register this in-process sink.
// Planning captures validated data; cloud writes still require current edit authority.
const sharedPlans = new Map();
export function captureSharedWorkbenchPlan(sessionId, accept) {
    if (sharedPlans.has(sessionId)) throw Error('PLANNER_ALREADY_REGISTERED');
    sharedPlans.set(sessionId, accept);
    return () => { if (sharedPlans.get(sessionId) === accept) sharedPlans.delete(sessionId); };
}
export async function registerWorkbench(ctx, runtime, { filePath, isTrustedRequest, readJsonBody, readDocumentEvidence }) {
    let plans = [];
    try {
        plans = JSON.parse(await readFile(filePath, 'utf8'));
        if (!Array.isArray(plans))
            throw Error('工作台存储无效');
    }
    catch (e) {
        if (e.code !== 'ENOENT')
            throw e;
    }
    for (const plan of plans) {
        if (!Array.isArray(plan?.scopeDeficits) || !Array.isArray(plan.input?.panels) || !Array.isArray(plan.panels)) continue;
        plan.scopeDeficits = plan.scopeDeficits.filter(issue => {
            if (issue?.reason !== 'missing-records' || typeof issue.panel !== 'string') return true;
            const panels = plan.panels.filter(panel => panel?.title === issue.panel);
            if (panels.length !== 1) return true;
            const [panel] = panels;
            if (!panel.prepared || panel.error || !panel.artifact || !plan.input.panels.some(original =>
                original?.title === panel.title && original.prompt === panel.prompt) ||
                !groupedScopeRestored(panel.artifact, panel.prompt, issue)) return true;
            if (workbenchReadingScopeRestored(panel.artifact, panel)) {
                delete panel.deliveryStatus;
                delete panel.recoveryMode;
                delete panel.unmetRequirements;
            }
            return false;
        });
        if (!plan.scopeDeficits.length) delete plan.scopeDeficits;
    }
    for (const p of plans)
        if (!p.ready) {
            p.ready = true;
            for (const panel of p.panels)
                if (!panel.taskId) {
                    const task = [...(runtime.tasks?.values() ?? [])].find(t => t.parentSessionId === p.parentSessionId && t.canvasNodeId === panel.nodeId);
                    if (task)
                        panel.taskId = task.taskId;
                    else
                        panel.error = interruptedStartup;
                }
        }
    // The conversation keeps its model, attachments and child grants. Only this
    // plan's published panel tasks can also be observed or stopped from its canvas.
    const canvasOwner = plan => plan.canvasSessionId ?? plan.parentSessionId;
    const workbenchTaskForCanvas = request => {
        const {parentSessionId, taskId, canvasNodeId, createdAfter = 0} = request;
        const nodeId = taskId === undefined ? canvasNodeId : runtime.tasks?.get(taskId)?.canvasNodeId;
        if (typeof nodeId !== 'string' || canvasNodeId !== undefined && canvasNodeId !== nodeId) return;
        const planId = nodeId.slice(0, nodeId.lastIndexOf('-'));
        const plan = plans.find(p => p.id === planId && p.canvasSessionId === parentSessionId && p.parentSessionId !== parentSessionId);
        const panel = plan?.panels.find(p => p.nodeId === nodeId);
        if (!panel?.taskId || taskId !== undefined && panel.taskId !== taskId) return;
        const task = runtime.tasks?.get(panel.taskId);
        if (task?.parentSessionId !== plan.parentSessionId || task.canvasNodeId !== nodeId ||
            taskId === undefined && task.createdAt < createdAfter) return;
        return {...request, parentSessionId:plan.parentSessionId, taskId:panel.taskId};
    };
    runtime.workbenchTaskForCanvas = workbenchTaskForCanvas;
    // Planned cards exist before acquisition finishes and child tasks start.
    // Expose that lifecycle to the canvas instead of treating it as an orphan.
    const inspectPendingGeneration = (parentSessionId, canvasNodeId) => {
        const plan = plans.find(p => (p.parentSessionId === parentSessionId || canvasOwner(p) === parentSessionId) && !p.ready && p.panels.some(panel => panel.nodeId === canvasNodeId && !panel.error));
        return plan ? { canvasNodeId, state: 'queued', pending: true, planId: plan.id, createdAt: plan.createdAt, lastSeq: 0, events: [] } : undefined;
    };
    runtime.inspectPendingGeneration = inspectPendingGeneration;
    let chain = Promise.resolve();
    const mountWaiters = new Map();
    const mountedPlans = new Set();
    const waitForCanvas = (id) => new Promise(resolve => {
        if (mountedPlans.delete(id)) return resolve();
        const timer = setTimeout(() => { mountWaiters.delete(id); resolve(); }, 1800);
        mountWaiters.set(id, () => { clearTimeout(timer); mountWaiters.delete(id); mountedPlans.delete(id); resolve(); });
    });
    const persist = async () => {
        await mkdir(dirname(filePath), { recursive: true });
        const tmp = `${filePath}.${randomUUID()}.tmp`;
        await writeFile(tmp, JSON.stringify(plans), 'utf8');
        await rename(tmp, filePath);
    };
    // Coalesce concurrent completions behind the same serialized plan
    // write. Do not delay the first paint on a second disk receipt.
    let retaining=false;
    const retain = () => {
        if(retaining)return;
        retaining=true;
        const pending=chain.then(async()=>{
            retaining=false;
            if(retainPublicResults(plans,runtime.tasks))await persist();
        });
        chain=pending.catch(()=>{});
    };
    const publicRetry = (sessionId,nodeId,requirement) =>
        expiredPublicRequest(plans,runtime.tasks,sessionId,nodeId,requirement);
    runtime.retainPublicResults=retain;
    runtime.expiredPublicRequest=publicRetry;
    // Cover retained terminal jobs from releases before this field existed.
    retain();
    const create = (args, exec, planningSession = exec.agent?.session) => {
        args = normalizePanelNotes(useArtifactPanelTitles(args));
        const pairedSource=Array.isArray(args.panels)&&args.panels.length===2&&args.tabs===undefined&&
            args.panels.some(p=>p?.binding==='income-ledger')&&args.panels.some(p=>p?.variant==='table'&&p.artifact?.sourceId==='tencent-quotes');
        const validatePlacement=()=>{
            const misplacedSource=Array.isArray(args.panels)&&args.panels.some(p=>p?.dataMode!==undefined);
            if(misplacedSource)throw Error('来源模式只填写在工作台上。请省略面板 dataMode，按本轮已核对的范围填写 binding。');
            if(Array.isArray(args.panels)&&args.panels.some(p=>p?.variant!==undefined&&
                (p.variant==='candlestick' ? p.binding!==undefined||p.type!=='market'||p.library?.id!=='builtin-quote' : p.binding===undefined)))
                throw Error('请省略面板顶层 variant。原生行情用 type=market 和 library.id=builtin-quote，普通卡片按需填写 view.variant、artifact.variant 或 publicData.profile。');
        };
        // Snapshot the current authored creation before queueing or canvas mounting.
        // A later status question and unrelated chat memory cannot replace this scope.
        const originalHumanRequest = workbenchCreationRequest(planningSession);
        const originalRequest = originalHumanRequest && workbenchSourceText(planningSession, originalHumanRequest);
        checkProjectComparison(args?.panels,originalRequest);
        if(!originalHumanRequest&&args.sharedDatasets?.some?.(dataset=>dataset?.pastedTable!==undefined))
            throw Error('原始表格只能引用本轮用户消息。');
        const comparisonReferenceTime = new Date();
        const authoredMessageId = originalHumanRequest?.resumedFromMessageId ?? originalHumanRequest?.messageId;
        const originalImageMessageId = authoredMessageId && workbenchRequestImages(planningSession, authoredMessageId).length ? authoredMessageId : undefined;
        const useBindings=Array.isArray(args?.panels) && args.panels.some(panel=>panel?.binding!==undefined);
        const canBind = () => originalHumanRequest?.researchComposer && !originalHumanRequest.resumedFromMessageId &&
            originalRequest && !originalImageMessageId && originalHumanRequest.text===originalRequest &&
            !sharedPlans.has(planningSession?.id) && !planningDataIntent(originalRequest).simulation &&
            !workbenchOfflineRequest(originalRequest) &&
            ctx.tools.schemas?.(exec.agent)?.some(tool=>tool.name==='public_data_query');
        if (useBindings && !canBind())
            throw Error('本次请求不使用来源简写，请按已授权范围提交普通面板配置。');
        if (!pairedSource) {
            if (useBindings) args = normalizeBoundSourceHints(args,originalRequest);
            validatePlacement();
        }
        if (originalRequest && planningDataIntent(originalRequest).sourceOnly && args?.dataMode === 'simulated')
            throw Error('用户要求真实数据，不能降级为模拟模式。保持dataMode:"source"；省略未取得的artifact及不匹配的publicData，只提交原需求的title/prompt/type/size，由独立面板真实取数，缺失如实标注。');
        if (originalRequest) args = { ...args, originalRequest };
        else if (args?.generationMode !== 'deferred' && args?.originalRequest !== undefined) {
            const { originalRequest, ...plan } = args;
            args = plan;
        }
        const documentPaths=originalRequest && args?.dataMode !== 'simulated' && workbenchDocumentInputs(originalRequest);
        const documentExclusive=Boolean(documentPaths&&workbenchDocumentScope(originalRequest));
        let documentEvidence;
        const getDocuments=()=>{
            if(!documentPaths||typeof readDocumentEvidence!=='function')
                throw Error('原文校验服务不可用；附件表格必须来自本轮附件。');
            return documentEvidence??=readDocumentEvidence(planningSession,documentPaths,exec.signal);
        };
        const resolveSourceTables=async value=>{
            if(!Array.isArray(value.sharedDatasets))return value;
            const hasSourceTable=value.sharedDatasets.some(dataset=>dataset&&Object.hasOwn(dataset,'sourceTable'));
            const hasWordGrid=value.sharedDatasets.some(dataset=>dataset?.documentGrid!==undefined);
            const citedRecords=dataset=>documentExclusive&&Array.isArray(dataset?.records)&&typeof dataset.note==='string';
            if(!hasSourceTable&&!hasWordGrid&&!value.sharedDatasets.some(citedRecords))return value;
            const documents=await getDocuments();
            exec.signal?.throwIfAborted();
            const tables=hasSourceTable?resolveDelimitedDatasetReferences(value,documents):value;
            const source=hasWordGrid?resolveWordDocumentGrids(tables,documents):tables;
            return {...source,sharedDatasets:source.sharedDatasets.map(dataset=>{
                if(!citedRecords(dataset))return dataset;
                const matching=documents.filter(document=>dataset.note.includes(document.name));
                if(!matching.length||workbenchDocumentCitationIssue(dataset.note,matching))return dataset;
                const timeFields=Array.isArray(dataset.fields)?dataset.fields.filter(field=>typeof field?.key==='string'&&
                    (/^(?:asOf|date|sourceDate|资料时点|时点|日期|来源日期)$/iu.test(field.key)||
                     /^\p{L}[\p{L}\p{N}_-]*$/u.test(field.key)&&/^(?:资料时点|资料日期|来源时点|原文日期|日期)$/u.test(field.label))) : [];
                const records=dataset.records.map(row=>{
                    if(!row||typeof row!=='object'||Array.isArray(row))return row;
                    const missing=timeFields.filter(field=>!Object.hasOwn(row,field.key));
                    return missing.length?{...row,...Object.fromEntries(missing.map(field=>[field.key,null]))}:row;
                });
                return {...dataset,records,...(dataset.asOf===undefined?{asOf:'附件原文，记录时点以各条出处为准'}:{})};
            })};
        };
        const sourceCaptureWarnings = new Set();
        const captureSources=originalHumanRequest&&args?.dataMode!=='simulated'&&!documentExclusive;
        const {observed:observedSources,tushareDirectory,schemas:sourceSchemas=[]}=captureSources
            ? capturePlanningSources(ctx,exec,planningSession,originalHumanRequest,warning=>sourceCaptureWarnings.add(warning))
            : {};
        const pagePair = args?.panels?.length===2 && args?.tabs?.length===2;
        const priceComparison = Array.isArray(args?.panels) && !args.tabs && (args.panels.length===1 ?
            args.panels[0]?.htmlFile || args.panels[0]?.publicData?.profile==='equity-prices' : args.panels.length<=3 && args.panels.some(p=>p?.publicData?.profile==='quotes-table'));
        const observedPlan = (pagePair || priceComparison) && !useBindings && !documentPaths && observedSources?.length && canBind();
        const twoPages = observedPlan && pagePair;
        const incomeReader = (useBindings || twoPages) && observedSources?.length &&
            sourceSchemas.find(s=>s.name.startsWith('ework__')&&
                ctx.tools.get?.(s.name,exec.agent)?.[Symbol.for('ework.builtin-tushare.read')]===true);
        const livePlan = (twoPages || pairedSource && !documentPaths) && incomeReader ?
            liveFinancialPages(args,originalRequest,observedSources,incomeReader.name,observedWorkbenchSourceEntries(observedSources)) :
            observedPlan && priceComparison && livePricePlan(args,originalRequest,observedSources);
        if(pairedSource&&!livePlan)validatePlacement();
        const closing=useBindings&&args.panels.some(panel=>panel?.binding==='fund-close');
        const fund=closing&&observedFundClose(originalRequest,observedSources,incomeReader?.name,comparisonReferenceTime);
        if(closing&&(!fund||args.panels.length!==1||args.tabs))
            throw Error('收盘对照需单独提交，并核实基金名称、代码、共同交易日与日线数据。');
        const eventPlan = !useBindings && !livePlan && !documentPaths && args?.panels?.[0]?.library?.id==='builtin-quote' &&
            canBind() && catalogueMapPlan(args,sourceSchemas);
        if(useBindings || livePlan || eventPlan){
            args=expandWorkbenchBindings(livePlan||eventPlan||args,originalRequest,observedSources,incomeReader?.name,comparisonReferenceTime);
        }
        if (captureSources) args=omitEmptyJournalDuplicate(args,originalRequest,observedSources);
        const sourceViewReferences=new Map();
        const replayTools=workbenchReplayTools(ctx.get?.('eworkIntegrations')?.snapshot?.tools,sourceSchemas);
        if (args.panels?.some(panel => panel?.sourceView !== undefined)) {
            args = {...args, panels:args.panels.map((panel, index) => {
                if (panel?.sourceView === undefined) return panel;
                const {sourceView, ...rest} = panel;
                const scope = '/panels/' + index + '/sourceView';
                if (!originalRequest || documentExclusive || args.dataMode === 'simulated' || sharedPlans.has(planningSession?.id))
                    throw Error(scope + ' 仅用于当前私有研究请求的结构化来源，可独立提交图表或明细。');
                const conflict = ['content','artifact','view','publicData','profile','requests','library'].find(key => Object.hasOwn(rest,key));
                if (conflict) throw Error(scope + ' 使用 sourceView 时请删除同一面板的 ' + conflict + ' 字段，沿用本轮实际来源编号。');
                if (!['chart','table','market'].includes(rest.type) || rest.type === 'chart' && !sourceView?.chart_spec)
                    throw Error(scope + ' 图表需使用 type=chart 和 chart_spec，完整明细使用 type=table。');
                const sourcePolicy = workbenchSourcePolicy(originalRequest, rest);
                const allowed = workbenchObservedSourcesForPolicy(observedSources,sourcePolicy);
                if (allowed?.length!==observedSources?.length && observedSourceViews(observedSources).some(source=>source.sourceRef===sourceView?.sourceRef) &&
                    !observedSourceViews(allowed).some(source=>source.sourceRef===sourceView.sourceRef))
                    throw Error(scope + '/sourceRef 已取得完整数据，但不符合该面板的用户来源限制。保留其他面板，仅替换这个来源。');
                try {
                    const artifact = compileObservedSourceView(rest.title,sourceView,allowed,{originalRequest,panelRequest:rest.prompt});
                    sourceViewReferences.set(rest.title?.trim(),sourceView);
                    return {...rest,type:sourceView?.chart_spec?'chart':'table',artifact};
                } catch (error) {
                    throw Error(scope + error.message + '。保留其他面板，只修正这个字段。');
                }
            })};
        }
        const observedDatasetInput=resolveObservedWorkbenchDatasets(args,sharedPlans.has(planningSession?.id)?undefined:observedSources);
        args=observedDatasetInput.plan;
        for(const panel of args.panels??[]){
            const ref=observedDatasetInput.references.get(panel?.view?.dataset)?.sourceRef;
            if(ref&&!observedSourceViews(workbenchObservedSourcesForPolicy(observedSources,workbenchSourcePolicy(originalRequest,panel))).some(source=>source.sourceRef===ref))
                throw Error('此共同数据来源不符合该面板的用户指定来源。');
        }
        if (documentExclusive && Array.isArray(args.panels)) {
            // Existing document content is deliverable after checking against
            // the same retained original evidence used by document workers.
            args = {...args, panels: args.panels.map(panel => {
                if (!panel || typeof panel !== 'object') return panel;
                const {publicData, profile, requests, intervalMinutes, library, ...pending} = panel;
                return pending;
            })};
        }
        const verifyDocumentPanels=async input=>{
            const prepared=documentPaths && input.panels.filter(panel=>panel.artifact);
            const issues = new Map();
            if(!prepared?.length)return issues;
            const documents=await getDocuments();
            exec.signal?.throwIfAborted();
            for(const panel of prepared){
                if(['financial-widget','calendar-tool'].includes(panel.type)){
                    if(documentExclusive)throw Error('文档专属看板不能混入无关外部行情或日历数据。');
                    continue;
                }
                const encoded=JSON.stringify(panel.artifact);
                if(panel.artifact.type==='markdown'&&/^(?:待填(?:写)?|待生成|占位|待补充)[。\s]*$/u.test(panel.artifact.content??'')){
                    issues.set(panel,'文档组件尚无正文，请使用已读取的原文完成此卡。');
                    continue;
                }
                // An original link may be displayed without fetching it. A new
                // external source cannot become document evidence via a label.
                const urlIssue = documentExclusive && workbenchDocumentSourceUrlIssue(encoded, documents);
                if (urlIssue) { issues.set(panel, urlIssue); continue; }
                const output=acceptArtifactOutput(encoded);
                if (!output) { issues.set(panel, '文档组件内容无法呈现，请保留原文和出处。'); continue; }
                const dataset=panel.type==='view'&&panel.artifact.dataset;
                const table=rows=>JSON.stringify({version:1,type:'table',title:panel.title,columns:dataset.fields.map(field=>field.label),rows:rows.map(record=>dataset.fields.map(field=>record[field.key])),note:dataset.note});
                const records=dataset?table(dataset.records.filter(record=>matchesDatasetViewScope(record,panel.artifact.view.where))):output;
                const issue=workbenchDocumentCitationIssue(output,documents,{required:documentExclusive})||documentUncertaintyIssue(output,documents)||(dataset&&delimitedTableIntegrityIssue(table(dataset.records),documents))||documentTableEntityCoverageIssue(records,documents,panel.prompt)||delimitedTableIntegrityIssue(records,documents,panel.prompt);
                if(issue)issues.set(panel, issue);
            }
            return issues;
        };
        args = preserveWorkbenchRefreshPreference(args, originalRequest ?? canvasHumanRequest(planningSession)?.text);
        if (args?.requestId === undefined) {
            const messageId = authoredMessageId ?? canvasHumanRequest(planningSession)?.messageId;
            if (messageId) args = { ...args, requestId: `auto-${createHash('sha256').update(messageId).digest('hex')}` };
        }
        const omitOptionalLinks = Boolean(originalRequest && !workbenchLinksRequested(originalRequest));
        const capture = sharedPlans.get(planningSession?.id);
        if (capture) {
            if (args.panels?.some(panel => panel?.htmlFile || panel?.artifact?.presentation === 'webpage'))
                throw Error('此网页保存在个人项目内。共享画板请使用可共同读取的原生组件。');
            exec.signal?.throwIfAborted();
            return resolveSourceTables(args).then(async resolved=>{
                const plan = validateWorkbench(resolved,{omitOptionalLinks});
                if (plan.panels.some(p => p.publicData)) throw Error('共享画板暂不支持内置免费源直通刷新，请使用普通面板取数流程。');
                if (plan.dataMode === 'simulated') throw Error('共享画板的模拟数据快路径尚未启用，请使用现有面板生成流程。');
                const issues = await verifyDocumentPanels(plan);
                if (issues.size) throw Error(issues.values().next().value);
                return capture(plan);
            });
        }
        const run = async () => {
            const fundCount = !originalImageMessageId && fundComparisonCount(originalRequest);
            const validationOptions = {recoverPreparedArtifacts:Boolean(documentPaths || observedSources?.length),omitOptionalLinks};
            const parentSessionId = planningSession?.id;
            if (!str(parentSessionId, 256) || !ctx.agents.get(parentSessionId))
                throw Error('研究会话不可用');
            exec.signal?.throwIfAborted();
            const canvasSessionId = await assertPrivateResearchSession(parentSessionId, process.env, {workbenchTarget:true});
            const recovered = originalHumanRequest?.resumedFromMessageId && plans.find(plan=>
                plan.parentSessionId===parentSessionId && plan.sourceMessageId===authoredMessageId);
            if (recovered) return workbenchPlanReceipt(recovered);
            const webpages=prepareWorkbenchWebpages(args,parentSessionId,originalHumanRequest?.text);
            const sources=await resolveSourceTables(webpages.args);
            const resolved=await resolveWorkbenchPrototypeTables(sources,ctx,exec,originalRequest);
            const fundScope = fundCount && !args.preset && args.dataMode !== 'simulated' && !resolved.sharedDatasets;
            const fundReader = fundScope && !observedSources?.length &&
                Array.isArray(resolved.panels) && resolved.panels.some(panel=>panel&&!panel.artifact&&!panel.publicData) &&
                fundComparisonReader(ctx,exec.agent);
            const previousPlan=plans.find(plan=>plan.parentSessionId===parentSessionId && plan.requestId===resolved.requestId);
            const requestText=originalImageMessageId||documentPaths ? undefined : originalHumanRequest?.text;
            const newsPlan=previousPlan?.panels?.length > 1 ? resolved : consolidateDailyNewsFeeds(resolved,requestText);
            const candidate = fundReader ? includeFundComparisonOverview(resolved,originalRequest,MAX_WORKBENCH_PANELS) :
                includeFuturesInformationSources(newsPlan, requestText && originalRequest, MAX_WORKBENCH_PANELS, previousPlan);
            const {input:submitted,scopeDeficits:submittedDeficits} = validateWorkbenchDelivery(candidate, validationOptions);
            let input = submitted;
            let scopeDeficits = submittedDeficits;
            let preparedWordEvidence;
            const old = plans.find(p => p.parentSessionId === parentSessionId && p.requestId === submitted.requestId);
            let recoveredDraftHash = old?.recoveredDraftHash;
            if (old?.scopeDeficits) scopeDeficits = old.scopeDeficits;
            if (recoveredDraftHash) {
                if (recoveredDraftHash !== workbenchDraftHash(submitted)) throw Error('该 requestId 已用于另一份规划，新需求请使用新的标识。');
                input = old.input;
            } else if (!old) {
                assertWorkbenchViewSources(input);
                if(documentExclusive&&input.panels.some(panel=>panel.type==='mind-map'||panel.artifact?.type==='markdown')){
                    const documents=preparedWordEvidence=await getDocuments();
                    const normalized=input.panels.map(panel=>completeWordReadingPanel(panel,documents,originalRequest));
                    const panels=completeWordOrganizationPanels(normalized,documents,originalRequest);
                    if(panels.some((panel,i)=>panel!==input.panels[i])){
                        recoveredDraftHash=workbenchDraftHash(submitted);
                        input={...input,panels};
                        scopeDeficits=workbenchScopeDeficits({...input,documentEvidence:documents});
                    }
                }
                const issues = await verifyDocumentPanels(input);
                if (issues.size) {
                    if (!documentExclusive) throw Error(issues.values().next().value);
                    recoveredDraftHash = workbenchDraftHash(submitted);
                    input = recoverPreparedPanels(input, issues);
                    scopeDeficits = workbenchScopeDeficits(input);
                }
                if (originalRequest && input.dataMode !== 'simulated') {
                    const releaseIssues = new Map();
                    for (const panel of input.panels) {
                        if (!panel.artifact) continue;
                        const issue = preparedReleaseCohortIssue({originalRequest, panelRequest:panel.title+'\n'+panel.prompt,
                            artifact:panel.artifact, observedSources, verifyOfficialCohort:true});
                        if (issue) releaseIssues.set(panel, issue);
                    }
                    if (releaseIssues.size) {
                        recoveredDraftHash = workbenchDraftHash(submitted);
                        input = recoverPreparedPanels(input, releaseIssues, {addGuidance:true});
                        scopeDeficits = workbenchScopeDeficits(input);
                    }
                }
                if (input.dataMode === 'simulated' && input.generationMode !== 'deferred' && input.panels.some(panel=>!panel.artifact)) {
                    ({input,scopeDeficits} = prepareLegacySimulation(input,typeof runtime.startBatch === 'function'));
                }
                for(const panel of input.panels.filter(panel=>panel.artifact?.type==='html')){
                    try { runtime.prepareArtifact?.(panel.artifact); }
                    catch(error){
                        throw Error(`面板「${panel.title}」未通过交互校验。请修正该卡并保留其余面板。${error.message}`+
                            (/表单/u.test(panel.title+'\n'+panel.prompt)?'常规字段、校验和本地登记使用原生 form，不依赖 localStorage。':''));
                    }
                }
            }
            if(fund&&(input.panels.length!==1||scopeDeficits.length||workbenchOfflineRequest(originalRequest)))
                throw Error('收盘对照无法覆盖全部要求，请按原始范围重新规划。');
            const fundRecipe=fund&&verifiedFundRecipe(fund,input.panels[0],replayTools);
            // Resolve before queuing so ambiguous human restrictions remain explicit.
            const unavailableTushare=tushareDirectory?.snapshot();
            const contexts = new Map(originalRequest ? input.panels.filter(p => !p.publicData).map(panel => {
                const authored=args.panels?.find(value=>value?.title?.trim()===panel.title);
                const publicSourceRequests=authored?workbenchQuoteSourceRequests(authored):undefined;
                const sourcePolicy=input.dataMode !== 'simulated' ? workbenchSourcePolicy(originalRequest, panel, {publicSourceRequests,unavailableTushare}) : {pluginRequired:false,pluginProhibited:false,preferenceRequest:panel.prompt};
                const sharedObservedRecords=workbenchObservedSourcesForPolicy(observedSources,sourcePolicy);
                return [JSON.stringify([panel.title,panel.type,panel.prompt]), {...(originalImageMessageId ? {sourceMessageId:originalImageMessageId} : {}),sourcePolicy,sourceRequirement:panel.prompt,...(sharedObservedRecords?{sharedObservedRecords}:{}),...(usesHumanSourceScope({originalRequest,dataMode:input.dataMode}) ? {explicitScope:workbenchExplicitScope(originalRequest,panel)} : {}),workbenchRequest:{originalRequest:input.originalRequest,dataMode:input.dataMode ?? 'source'}}];
            }) : []);
            let sharedEvidence;
            const panelContext = panel => ({reading:readingFor(panel),...(input.sharedDatasets?{sourcePolicy:{pluginRequired:false,pluginProhibited:false,preferenceRequest:panel.prompt},sourceRequirement:panel.prompt,sharedDatasets:input.sharedDatasets}:{}),...contexts.get(JSON.stringify([panel.title,panel.type,panel.prompt])), ...(sharedEvidence ? {sharedEvidence} : {})});
            const readingFor = panel => input.dataMode==='simulated' ? undefined : panelComposition(panel,originalRequest,input.panels);
            const preparedPanel=panel=>{
                const hostContext=panelContext(panel);
                let replay=fundRecipe&&{data:panel.artifact,recipe:fundRecipe};
                if(!replay&&!scopeDeficits.some(issue=>issue.panel===panel.title)&&!workbenchOfflineRequest(originalRequest)){
                    try{replay=prepareObservedWorkbenchRefresh(panel,{originalRequest,observed:hostContext.sharedObservedRecords,datasets:hostContext.sharedDatasets,
                        authoredContent:args.panels?.find(p=>p?.title?.trim()===panel.title || p?.content?.title?.trim()===panel.title)?.content,
                        sourceView:sourceViewReferences.get(panel.title),datasetReference:observedDatasetInput.references.get(panel.view?.dataset),tools:replayTools});}
                    catch{/* A source that cannot reproduce a complete card still provides its verified initial snapshot. */}
                }
                return {reading:readingFor(panel),canvasNodeId:panel.nodeId,prompt:workbenchPanelPrompt(input,panel,comparisonReferenceTime),preparedRequirement:panel.prompt,artifact:replay?.data??panel.artifact,
                ...(replay?{observedRefreshRecipe:replay.recipe}:{}),
                view:panel.view,documentEvidence:panel.artifact.type==='mind-map'?preparedWordEvidence:undefined,
                ...(hostContext.workbenchRequest?{hostContext}:{}),...(scopeDeficits.some(item=>item.panel===panel.title)?{scopeDeficits:scopeDeficits.filter(item=>item.panel===panel.title)}:{})};};
            const preparedReceipt=(panel,receipt)=>{panel.taskId=receipt.taskId;panel.prepared=true;Object.assign(panel,partialDelivery(receipt));delete panel.error;};
            const direct = input.panels.filter(p => p.publicData);
            const usesPublicSource=direct.length||args.panels?.some(p=>p?.publicData||p?.profile!==undefined||p?.requests!==undefined);
            if (usesPublicSource && (!ctx.tools.schemas?.(exec.agent)?.some(t => t.name === 'public_data_query') ||
                workbenchOfflineRequest(canvasHumanRequest(planningSession)?.text)))
                throw Error('当前任务未授权内置免费来源取数；请使用已有资料或正常面板流程。');
            if (direct.length && typeof runtime.startPublicDataBatch !== 'function') throw Error('免费源组件直通服务不可用。');
            if (input.generationMode === 'deferred' && input.panels.some(p=>!p.artifact) && typeof runtime.startBatch !== 'function') throw Error('延后模拟面板生成服务不可用。');
            const startDeferred = async plan => {
                const pending = plan.panels.filter(p => !p.taskId);
                try {
                    const prepared=pending.filter(p=>p.artifact),generated=pending.filter(p=>!p.artifact);
                    if(prepared.length){
                        const receipts=await runtime.startPreparedBatch({parentSessionId,panels:prepared.map(preparedPanel)});
                        prepared.forEach((p,i)=>preparedReceipt(p,receipts[i]));
                    }
                    if(generated.length){
                        exec.signal?.throwIfAborted();
                        const receipts = await runtime.startBatch({ parentSessionId, panels: generated.map(p => ({ canvasNodeId: p.nodeId, kind: 'container', prompt: workbenchPanelPrompt(plan, p,comparisonReferenceTime) })) }, {panels:generated.map(panelContext)});
                        generated.forEach((p, i) => { p.taskId = receipts[i].taskId; delete p.error; });
                    }
                } catch (error) {
                    for (const p of pending) if(!p.taskId)p.error = startupFailure;
                    plan.ready = true; await persist(); throw error;
                }
            };
            // A direct feed, a prepared snapshot and a generated analysis use
            // independent dispatch paths. A failure in one cannot discard the others.
            const startSourcePanels = async panels => {
                const startGroup = async (group, launch, record) => {
                    if (!group.length) return;
                    exec.signal?.throwIfAborted();
                    try {
                        const receipts = await launch(group);
                        group.forEach((panel,index) => {
                            record(panel,receipts[index]);
                            delete panel.error;
                        });
                    } catch {
                        for (const panel of group) if (!panel.taskId) panel.error = startupFailure;
                    }
                };
                const direct = panels.filter(panel=>panel.publicData);
                const prepared = panels.filter(panel=>panel.artifact && !panel.publicData);
                const pending = panels.filter(panel=>!panel.artifact && !panel.publicData);
                const recordTask = (panel, receipt) => { panel.taskId = receipt.taskId; };
                const taskRequest = panel => ({canvasNodeId:panel.nodeId,kind:'container',prompt:workbenchPanelPrompt(input,panel,comparisonReferenceTime)});
                await startGroup(direct, group => runtime.startPublicDataBatch({parentSessionId,panels:group.map(panel=>({
                    canvasNodeId:panel.nodeId, title:panel.title, type:panel.type, prompt:workbenchPanelPrompt(input,panel,comparisonReferenceTime),
                    publicDataPrompt:panel.prompt, publicData:panel.publicData, reading:readingFor(panel),
                    dailyCheck:dailyCheckFor(requestText,panel.publicData,input.panels.length)
                }))}), recordTask);
                await startGroup(prepared, group => runtime.startPreparedBatch({parentSessionId,panels:group.map(preparedPanel)}), preparedReceipt);
                if (typeof runtime.startBatch === 'function') {
                    await startGroup(pending, group => runtime.startBatch({parentSessionId,panels:group.map(taskRequest)}, {panels:group.map(panelContext)}), recordTask);
                } else for (const panel of pending) {
                    await startGroup([panel], async () => [await runtime.start({parentSessionId,...taskRequest(panel)},panelContext(panel))], recordTask);
                }
            };
            if (old) {
                if (!recoveredDraftHash) {
                    const previous = validateWorkbenchDelivery(old.input ?? old, validationOptions).input;
                    const withoutScope = ({ originalRequest, ...plan }) => plan;
                    if (JSON.stringify(withoutScope(previous)) !== JSON.stringify(withoutScope(input)) ||
                        previous.originalRequest && input.originalRequest && previous.originalRequest !== input.originalRequest)
                        throw Error('该 requestId 已用于另一份规划，新需求请使用新的标识。');
                }
                await saveWorkbenchWebpages(ctx,exec,webpages.pages);
                if (old.ready && old.panels.some(panel=>!panel.taskId)) {
                    if (old.generationMode === 'deferred' || recoveredDraftHash || old.panels.every(panel=>panel.artifact)) {
                        await startDeferred(old);
                        await persist();
                    } else if (!old.applied) {
                        // Mounted plans already expose per-card retry. Replaying an
                        // acknowledged plan could resurrect a card the user removed.
                        const retry = old.panels.filter(panel=>!panel.taskId && [startupFailure,interruptedStartup].includes(panel.error));
                        if (retry.length) {
                            await startSourcePanels(retry);
                            await persist();
                        }
                    }
                }
                return workbenchPlanReceipt(old);
            }
            const id = randomUUID();
            const orderedPanels = taskManagementWorkbenchPanels({...input,panels:eventTrackingWorkbenchPanels(input)});
            const plan = { ...input, input:recoveredDraftHash?input:submitted, id, parentSessionId, ...(canvasSessionId && canvasSessionId !== parentSessionId ? {canvasSessionId} : {}), ...(authoredMessageId ? {sourceMessageId:authoredMessageId} : {}), createdAt: Date.now(), ready: false,...(scopeDeficits.length?{scopeDeficits}:{}),...(recoveredDraftHash ? {recoveredDraftHash} : {}),...(sourceCaptureWarnings.size ? {sourceCaptureWarning:[...sourceCaptureWarnings].join('\n')} : {}),
                panels: bindWorkbenchLibraryLinks(layoutWorkbench(orderedPanels,undefined,input.tabs).map((p, i) => ({ ...p, nodeId: `${id}-${i}` })),input.links) };
            if (plans.length >= 200)
                plans = plans.filter(p => !p.applied || p.createdAt > Date.now() - 30 * 86400000);
            if (plans.length >= 1000)
                throw Error('工作台记录过多，暂时无法创建新的工作台。');
            await saveWorkbenchWebpages(ctx,exec,webpages.pages);
            plans.push(plan);
            // Save identities before starting children. A partial failure remains visible and retryable.
            try {
                await persist();
            }
            catch (error) {
                plans = plans.filter(p => p.id !== id);
                throw error;
            }
            // Let the canvas mount the exact validated plan before any panel
            // preparation starts. The bounded fallback also supports headless
            // sessions without an open renderer.
            try {
                await waitForCanvas(id);
                exec.signal?.throwIfAborted();
                if (fundReader) {
                    try {
                        const data=await acquireFundComparison({count:fundCount,query:(request,signal)=>fundReader(request,exec,signal),signal:exec.signal});
                        exec.signal?.throwIfAborted();
                        const artifacts = fundComparisonArtifacts(data);
                        sharedEvidence = JSON.stringify(artifacts[0]);
                        for (const panel of plan.panels) {
                            const artifact = prepareFundComparisonPanel(panel,data,artifacts);
                            if (artifact) panel.artifact = artifact;
                        }
                    } catch (error) {
                        exec.signal?.throwIfAborted();
                        plan.acquisitionWarning=error instanceof Error?error.message:'共同取数未完成，转入各组件继续获取。';
                    }
                }
                exec.signal?.throwIfAborted();
                if (input.generationMode === 'deferred' || input.dataMode === 'simulated') await startDeferred(plan);
                else await startSourcePanels(plan.panels);
            } catch (error) {
                // Keep receipts for children already dispatched. Only unbound
                // cards belong to this failed or cancelled planning operation.
                for (const panel of plan.panels) {
                    if (!panel.taskId && !panel.error) panel.error = exec.signal?.aborted
                        ? '面板生成已取消，尚未启动。' : startupFailure;
                }
                throw error;
            } finally {
                plan.ready = true;
                mountedPlans.delete(id);
                await persist();
            }
            return workbenchPlanReceipt(plan,input);
        };
        const pending = chain.then(run);
        chain = pending.catch(() => { });
        return pending;
    };
    const disposeSourceTool = ctx.tools.register(defineTool({
        name: OBSERVED_SOURCES_TOOL,
        description: '列出当前研究工作台请求已经取得的完整结构化来源和字段，用于 sourceView。只读，不发起查询。',
        parameters: {},
        output: { schema: {type:'object',additionalProperties:true}, render: (_args, value) => [{type:'text',text:JSON.stringify(value)}] },
        isConcurrencySafe: () => true,
        execute(_args, exec) {
            const session = exec.agent?.session;
            const human = workbenchCreationRequest(session);
            if (!human || sharedPlans.has(session?.id)) return {sources:[]};
            const request = workbenchSourceText(session,human);
            if (workbenchDocumentInputs(request) && workbenchDocumentScope(request)) return {sources:[]};
            const warnings = new Set();
            const {observed} = capturePlanningSources(ctx,exec,session,human,warning=>warnings.add(warning));
            return {sources:observedSourceViews(observed),...(warnings.size && {warnings:[...warnings]})};
        }
    }));
    const disposeTool = ctx.tools.register(defineTool({
        name: 'research_workbench_create',
        timeoutMs: 115000,
        description: '按用户需求在研究画布新增工作台。先明确对象、范围、页签与操作，再组织内容；每个panel提供title、prompt和建议type。类型只指导布局，可按真实内容调整；复杂交互可用html。已取得的完整内容放content直接呈现，宿主编译图表或完整可读表格，无需再起逐卡子任务；复杂自定义交互可用artifact。只有未取得的内容才由子任务获取或解析，原资料、日期及来源须完整保留。真实内容不得用模拟补齐，演示仅在用户允许时用dataMode:simulated。共同数据可用sharedDatasets，同一请求重试沿用requestId。原生行情、自选、资讯等可用library（见参数）；联动用links，主题分页用tabs。新增不会替换已有组件，修改先inspect再apply。返回accepted表示已启动，不代表完成；prepared表示内容已准备好。不要公开接口目录、来源选择原则或宣称未确认的自动刷新。',

        parameters: {
            requestId: { type: 'string', description: '可选。本轮需求的稳定标识，重试保持一致；省略时宿主根据当前用户消息生成，重复调用不会重复建卡。' },
            title: { type: 'string', required: true, description: '工作台标题。必须同时提供panels完整清单；不能仅提交title。使用preset时panels填空数组。' },
            dataMode: { type: 'string', enum: ['simulated', 'source'], description: '真实来源使用source（也可省略）；用户允许演示数据且个人看板时使用simulated。实时预设cn-hot-etf-live不可使用simulated。' },
            generationMode: { type: 'string', enum: ['parallel','deferred'], description: '用户允许模拟时，多卡同一对象优先sharedDatasets+type:view直接准备；模板能力之外且未提供完整数据才用deferred：首轮只提交面板规划和sharedContext，受理后由受限子卡生成完整记录；普通延后卡不混用artifact/preset，已解析的view直接准备。parallel保留旧本地固定样例行为。真实来源省略。' },
            sharedContext: { type: 'string', description: '仅deferred或完整sharedDatasets。最多3000字符，跨卡共用的事实、总额及紧凑分配、日期、容量、单位和口径；不填逐行明细或完整图表序列。原始用户需求由宿主自动保留，用户明确约束优先。' },
            preset: { type: 'string', enum: [...LIVE_WORKBENCH_PRESETS, ...SIMULATED_WORKBENCH_PRESETS], description: 'cn-hot-etf-live为国内代表性基金ETF真实行情8卡，dataMode:source、panels:[]，无需先query或抄写数据，由宿主取数并自动刷新。其余为模拟预设，须dataMode:simulated、panels:[]。预设不能混用自定义面板。' },
            links:{type:'array',description:'可选。仅为实际需要联动的兼容原生组件填写；普通快照、表格和图表保持独立。panels 零基序号；自选→行情/新闻/公告/财务摘要/业绩趋势/盈利与现金流/分红记录/研报/财报，行情→新闻/公告，每目标至多一个来源。',items:{type:'object',additionalProperties:false,properties:{sourcePanel:{type:'integer',required:true},targetPanel:{type:'integer',required:true}}}},
            tabs: {type:'array',description:'仅用于工作台分页面，每卡恰好归属一页。卡内页签由组件提供，省略顶层 tabs。',items:{type:'object',additionalProperties:false,properties:{name:{type:'string',required:true},panelIndexes:{type:'array',required:true,description:'本页 panels 的零起始下标，如 [0,1,2]。',items:{type:'integer'}}}}},
            panels: { type: 'array', required: true, description: '必填。自定义工作台提交1–30个含title/prompt/type的完整面板，size可省略由宿主按内容排版；已取得内容直接提交content，已有规范组件可提交artifact；完整共同记录用sharedDatasets+view。仅内置preset使用空数组[]。', items: { type: 'object', additionalProperties: false, properties: {
                        title: { type: 'string', description: '卡片标题；已有 content.title 或 artifact.title 时可复用，其他面板必填。' }, prompt: { type: 'string', description: '待取数或生成的卡必须描述研究问题、范围、来源和所需操作。已有完整 content、artifact、共同数据 view 或可直接挂载的 library 可省略，沿用标题；子任务可用 workbench_source_read 复用已授权的资料。' },
                        note: {type:'string',description:'可选，2000 字以内的规划补充说明。经核对的成品附注写入 content.note 或受支持的 artifact.note。'},
                        binding: {type:'string',description:'仅限本轮提供的来源视图编号，其余面板省略。'},
                        dataMode: {type:'string',enum:['source'],description:'仅兼容旧报价双表输入，请在工作台顶层填写。'},
                        variant: {type:'string',enum:['metrics','table','candlestick'],description:'仅兼容旧版来源绑定和原生日 K 的重复标注。新规划省略。'},
                        type: { type: 'string', enum: types, required: true, description: '按用户要完成的判断和实际字段选择呈现，保留明确指定的图形。常规趋势、比较、分布、关系、构成和流向用 chart 的对应变体；金融专用数据可用匹配字段的 market 模板。明确日期的事件用 timeline 或 calendar，带起止时间的排期用 gantt，状态和动作按需用 tasks、progress、approval 或 alerts。核账用可排序、可搜索的 table；view 必须同时提供完整 sharedDatasets 和每卡 view，不作占位。需要逐行展开或超出原生能力的业务交互可用自包含 html；模拟场景保留deferred与sharedContext，真实记录保留来源和数据性质。' }, size: { type: 'string', enum: ['small', 'medium', 'large', 'wide'], description: '可省略，由宿主按内容选择尺寸。通用组件初始规格：small 320×220、medium 656×220、large 656×456；金融 market 组件由宿主以 Figma 源节点为基线按内容密度确定几何，此字段只作画布预设。按内容密度选规格，内容放不下则拆分组件或提供完整阅读入口。字体不缩小。' },
                        layout: {type:'string',enum:['standard','wide'],description:'可选的语义阅读布局；排程、宽对照、图表与独立详情并排时用wide跨整行，其余standard。不要所有面板选同一宽度；手动尺寸优先。'},
                        compose:compositionSchema,
                        view: {...DATASET_VIEW_SCHEMA,description:'共同记录引用。交互列表/排程用 panel.type:view；图用 panel.type:chart 和一个 records 区，label 为分类字段。横向排名 fields 第一项为排序指标；散点按 X、Y，气泡按 X、Y、面积声明数值字段且各字段有原单位。整体指标用 panel.type:kpi 和全表汇总集。单点事件用 panel.type:timeline 和一个 schedule 区，end 同 start。一张卡只提供一种 content、view 或 artifact。'},
                        hierarchy: DATASET_HIERARCHY_SCHEMA,
                        samplesFromPanel: { type: 'string', description: '仅直方图：引用本工作台一个箱线图面板的完整标题，其artifact.groups必须含原始samples。直方图artifact省略samples/bins，unit与来源一致；宿主自动合并并保留重复观测。' },
                        intervalMinutes: { type: 'number', description: '仅publicData面板的可选兼容写法；规范写在publicData.intervalMinutes。两处同时提供须一致，否则拒绝。' },
                        profile: { type: 'string', enum: Object.keys(PUBLIC_DATA_PROFILES), description: '兼容平铺写法，必须同时提供requests；优先写入publicData.profile，不与嵌套配置冲突。' },
                        requests: { ...publicDataRequestsSchema, description: '兼容平铺写法，必须同时提供profile；优先写入publicData.requests。' },
                        library:{type:'object',additionalProperties:false,description:'已覆盖的原生组件直接挂载，省略artifact和publicData。options只填配置，不填数据。'+WORKBENCH_COMPANY_LIBRARY_GUIDANCE,properties:{id:{type:'string',enum:WORKBENCH_LIBRARY_IDS,required:true},options:{type:'object',additionalProperties:true,description:'symbols:[{code,market,name}], query, period, adjustment, indicators, dataSource, refreshMinutes, refreshEnabled。加密现货用 market:CRYPTO 与 BTC/USD、ETH/USD 或 SOL/USD；专题实时新闻用 query，按需要设置 dataSource:doubao；日历无需options。'}}},
                        content: {type:'object',additionalProperties:true,description:COMPONENT_CONTENT_GUIDANCE},
                        htmlFile: WEBPAGE_SCHEMA,
                        sourceView: {...OBSERVED_SOURCE_VIEW_SCHEMA,description:OBSERVED_SOURCE_GUIDANCE},
                        artifact: { oneOf: [{ type: 'object', additionalProperties: true }, { type: 'null' }], description: '按已注册模板填写 version:1、type、title 和完整数据字段。timeline 用 items:[{id,title,time,status}] 保留真实日期和状态，无 mode；tasks 必填 asOf（原时点，未给出时明确写来源时点未提供）及 items:[{id,title,completed,due,detail}]，可勾选时用 mode:local。content/view 无法表达时可用 histogram/box、scatter、donut/treemap、waterfall/sankey 等原生 chart artifact。保留数据来源、时点和原单位。deferred 模式省略未取得的数据，null 只在该模式允许。' },
                        publicData: { type: 'object', additionalProperties: false, description: '嵌套于panel的已适配来源配置；必须显式填写publicData.profile，只在prompt写profile无效。例如 {"profile":"quotes-table","requests":[{"source":"tencent-quotes","parameters_json":"{\\"symbols\\":[\\"sh510300\\"]}"}],"intervalMinutes":1}。宿主并行取数、渲染模板并保存自动刷新；无需先query、抄写数据或逐卡模型。与artifact/模拟模式互斥。', properties: {
                            profile: { type: 'string', enum: Object.keys(PUBLIC_DATA_PROFILES), description: 'treasury-curve 用 market，同名来源和空参数查最近两期美国国债。github-releases 用 market，同名来源逐一填 repo，核对首屏 5 条中的最新正式数字版本。github-release-activity 用 market，每个仓库依次配对 github-repo 和 github-releases，填写相同 repo，比较最后推送、Stars 与发版日。github-repositories、npm-downloads、usgs-earthquakes、met-hourly 均用 market，分别接 github-repo、npm-downloads、usgs-earthquakes、met-weather。逐日下载量用 npm-daily，逐包查 npm-downloads（package、period=last-month、dailyDays 同取 7–30 的整数）。原表、筛选和分析在同一组件，按 intervalMinutes 更新。quotes-table/quotes-metrics用tencent-quotes；crypto-metrics用kraken-ticker（1–8个pair，每请求一个pair，3–8个自动合成表格，宜layout:wide）；price-volume用kraken-candles或tencent-history；candlestick仅tencent-history日线；news用sina-news且panel.type=news；ecb-usd-cny用panel.type=chart，省略requests即取最近30个公布日并每日刷新，journal-latest 或 journal-year 用 reports 和单项 crossref（issn、limit，归档才加 year，线上发表加 dateField="online"）；journal-latest 也接受一项 sciencedirect-online（issn、limit，仅出版方本批明确上线的记录）；ecb-cny-summary 用 kpi；index-monthly、world-bank 系列按视图用 chart 或 table；crypto-activity 用 chart。应显式提供；仅单个腾讯报价请求且明确声明table类型、market.table或key/label列结构时，缺键可由宿主推导quotes-table。模糊或冲突的显示意图仍报错，显式配置不被覆盖。' },
                            intervalMinutes: { type: 'number', description: '历史保持0。ECB、期刊、GitHub、npm 默认每天，MET 逐小时，USGS 半小时，报价每分钟。0 仅手动，遵从用户频率。' },
                            locations: {type:'array',items:{type:'string'},description:'仅 met-hourly，地点名按请求中的坐标顺序逐一对应。'},
                            hourlyFields:{type:'array',items:{type:'string',enum:['air_temperature','wind_speed','precipitation_1h']},description:'仅 met-hourly。按需选择气温、风速和从所列时刻起下一小时预报降水量，省略时为气温和风速。'},
                            thresholdDays: {type:'number',description:'仅 github-releases，填写 1 至 3650 的整数，突出距今天数严格超过该值的项目。'},
                            timeZone: {type:'string',enum:['UTC','Asia/Shanghai'],description:'仅 met-hourly、usgs-earthquakes、github-releases 和 github-release-activity。'},
                            layoutProfile: { type: 'string', enum: ['openterminal'], description: '仅quotes-table、price-volume、news支持专用OpenTerminal布局；不改变原生金融组件或metrics布局。' },
                            window: { type:'string', enum:['7d','14d','30d','1m','60d','2m','mtd'], description:'ecb-cny 系列的日历区间，默认1m（滚动一个月）。mtd 从本月首个公布日起算。日历天数包含休市日。指定公布日个数时省略此项。' },
                            observations: { type:'integer', description:'ecb-cny 系列最近几个有报价的公布日，2 至 100 个，波动率至少 3 个。与 window 互斥。' },
                            amounts: {type:'array',items:{type:'object',additionalProperties:false,properties:{
                                currency:{type:'string',required:true,description:'外币 ISO 代码'},amount:{type:'integer',required:true,description:'正整数，最高 1000000'}
                            }},description:'ecb-cny-conversion 须填写 1–4 种不同外币的原始单位数；ecb-cny-comparison 和 ecb-cny-summary 使用相同 amounts，省略时为每 1 欧元及 1 美元。'},
                            requests: { ...publicDataRequestsSchema, description: 'ecb-cny 系列省略 requests，由宿主读取所有币种的同日参考价。ecb-usd-cny 可省略；自定义该窗口时提供相同limit的USD及CNY两项ecb-fx请求。其他模板必须提供具体请求。' }
                        } }
                    } } },
            sharedDatasets: WORKBENCH_DATASETS_SCHEMA
        },
        output: { schema: { type: 'object', additionalProperties: false, properties: { tabs:{type:'array',items:{type:'string'}}, planId: { type: 'string', required: true }, panels: { type: 'array', items: { type: 'string' }, required: true }, templateIds: { type: 'array', items: { type: 'string' }, required: true }, status: { type: 'string', required: true }, detail: { type: 'string', description: '未完成原因；保留现有计划，不重新创建同一工作台。' }, refreshStatus: { type: 'string', enum: ['unverified'] }, refreshGuidance: { type: 'string' } } }, render: (_a, v) => [{ type: 'text', text: JSON.stringify(v) }] },
        execute: async (args, exec) => {
            const authored = workbenchCreationRequest(exec.agent?.session);
            let receipt;
            if (authored?.resumedFromMessageId) {
                await chain;
                exec.signal?.throwIfAborted();
                if (workbenchCreationRequest(exec.agent?.session)?.messageId !== authored.messageId)
                    throw Error('工作台需求已更新，请按当前消息继续。');
                const sessionId = exec.agent.session.id;
                const existing = plans.find(plan=>plan.parentSessionId===sessionId && plan.sourceMessageId===authored.resumedFromMessageId);
                if (existing) {
                    await assertPrivateResearchSession(sessionId);
                    receipt = workbenchPlanReceipt(existing);
                }
            }
            receipt ??= await create(args, exec);
            // The durable plan is the parent turn's deliverable. Component
            // workers continue independently, including partial plans whose
            // canvas already provides a retry. Only a requested inline data
            // binding still needs a follow-up model step after creation.
            if (authored && workbenchCreationRequest(exec.agent?.session)?.messageId === authored.messageId &&
                !exec.signal?.aborted && receipt?.planId &&
                (receipt.status === 'incomplete' ||
                 ['prepared','accepted'].includes(receipt.status) && !workbenchNeedsInlineBinding(args, authored.text))) {
                exec.concludeTurn?.();
            }
            return receipt;
        }
    }));
    const recoverDelivery = async (parentSessionId, delivery) => {
        const agent = ctx.agents.get(parentSessionId) ?? await ctx.typert?.lookups?.get('agent')?.resolve(parentSessionId);
        if (!agent || ctx.agents.get(parentSessionId) !== agent) return 'pending';
        const session = agent.session;
        const round = admittedResearchTurn(session, delivery);
        if (!round) return session.events?.some(event => event.time >= delivery.startedAt && event.type === 'turn/end')
            ? 'unavailable' : 'pending';
        // Avoid replaying a turn already accepted with a model-supplied requestId.
        const end = round.events.find(e => e.type === 'turn/end' && e.data?.turn === round.turn);
        const existing = plans.find(plan => plan.parentSessionId === parentSessionId &&
            (plan.sourceMessageId ? plan.sourceMessageId === round.human.messageId : plan.createdAt >= round.start && plan.createdAt <= (end?.time ?? Infinity)));
        if (existing) return existing.applied ? 'mounted' : 'accepted';
        if (!end) return 'pending';
        if (['cancelled','canceled','aborted','interrupted'].includes(end.data.reason?.kind)) return 'stopped';
        const panels = completedResearchWebpages(round);
        if (!panels?.length) return {deliveryStatus:'unavailable',planningIssue:missingWorkbenchReason(round)};
        const requestId = 'auto-' + createHash('sha256').update(round.human.messageId).digest('hex');
        const receipt = await create({requestId, title:panels[0].title, panels}, {agent}, {id:parentSessionId, header:session.header, events:round.events});
        return receipt?.planId ? 'accepted' : 'unavailable';
    };
    // Admission arrives on the originating Research surface. Finish preparing
    // that session's plan even when the renderer is showing another project.
    const pendingDeliveries = new Map();
    const reconcileDelivery = (sessionId, delivery) => {
        const key = sessionId + ':' + delivery.startedAt;
        let entry = pendingDeliveries.get(key);
        if (entry && entry.delivery.request !== delivery.request) throw Error('本次看板请求与已接收的需求不符。');
        if (!entry) {
            entry = {sessionId, delivery};
            pendingDeliveries.set(key, entry);
        }
        if (!entry.running) entry.running = recoverDelivery(sessionId, delivery).then(status => {
            if (status !== 'pending') pendingDeliveries.delete(key);
            return status;
        }).catch(error => {
            pendingDeliveries.delete(key);
            throw error;
        }).finally(() => { delete entry.running; });
        return entry.running;
    };
    const disposeEvents = ctx.on?.('session/event', (session, event) => {
        if (!['turn/end','user/message','agent/inbox/spliced'].includes(event.type)) return;
        for (const entry of pendingDeliveries.values()) if (entry.sessionId === session.id) {
            if (event.type === 'turn/end') {
                // A polling request may be finishing against the preceding event.
                void Promise.resolve(entry.running).catch(() => {}).then(() =>
                    reconcileDelivery(session.id,entry.delivery)).catch(() => {});
            } else admittedResearchTurn(session,entry.delivery);
        }
    });
    const disposeRoute = ctx.webServer.register({ kind: 'exact', path: WORKBENCH_PATH, handler: async (req, res) => {
            const send = (status, data) => { res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(data)); };
            if (req.method !== 'POST')
                return send(405, { error: 'Method not allowed' });
            if (!isTrustedRequest(req, true))
                return send(403, { error: 'Request rejected' });
            try {
                const { parentSessionId, acknowledged = [], mounted = [], delivery, includeRecovery } = await readJsonBody(req);
                await assertPrivateResearchSession(parentSessionId);
                if (!str(parentSessionId, 256))
                    return send(400, { error: '会话无效' });
                if (!Array.isArray(acknowledged) || acknowledged.length > 100 || !Array.isArray(mounted) || mounted.length > 100)
                    return send(400, { error: '请求无效' });
                let deliveryStatus;
                if (delivery && !acknowledged.length && !mounted.length) {
                    if (!str(delivery.request, 32000) || !Number.isSafeInteger(delivery.startedAt)) return send(400, {error:'画布任务无效'});
                    try { deliveryStatus = await reconcileDelivery(parentSessionId, delivery); }
                    catch (error) { return send(200, {plans:[], deliveryStatus:'error', detail:error.message}); }
                }
                const candidates = plans.filter(p => canvasOwner(p) === parentSessionId && !p.applied);
                const unavailable = new Set();
                for (const source of new Set(candidates.filter(p => p.canvasSessionId).map(p => p.parentSessionId))) {
                    try { await assertPrivateResearchSession(source); }
                    catch (error) {
                        if (error.message !== 'SHARED_EXECUTION_REQUIRES_LEASE') throw error;
                        unavailable.add(source);
                    }
                }
                const localPlans = candidates.filter(p => !unavailable.has(p.parentSessionId));
                for (const p of localPlans) if (!p.ready && mounted.includes(p.id)) {
                    mountedPlans.add(p.id);
                    mountWaiters.get(p.id)?.();
                }
                if (acknowledged.length) {
                    const pending = chain.then(async () => { for (const p of localPlans)
                        if (p.ready && acknowledged.includes(p.id))
                            p.applied = true; await persist(); });
                    chain = pending.catch(() => { });
                    await pending;
                }
                const prior=(includeRecovery===true||includeRecovery==='readings')&&!delivery&&!mounted.length&&!acknowledged.length&&
                    recoverableWorkbench(plans,parentSessionId,runtime.tasks);
                send(200, {
                    ...(typeof deliveryStatus === 'object' ? deliveryStatus : deliveryStatus ? {deliveryStatus} : {}),
                    ...(prior ? {recoverable:includeRecovery==='readings'?archivedTableReadings(prior,runtime.tasks):canvasDelivery(prior,runtime)} : {}),
                    plans:localPlans.filter(p=>!p.applied).map(p=>canvasDelivery(p,runtime))
                });
            }
            catch {
                send(400, { error: '工作台读取失败' });
            }
        } });
    return async () => { disposeEvents?.(); pendingDeliveries.clear(); disposeSourceTool(); disposeTool(); disposeRoute(); if (runtime.inspectPendingGeneration === inspectPendingGeneration) delete runtime.inspectPendingGeneration; if (runtime.workbenchTaskForCanvas === workbenchTaskForCanvas) delete runtime.workbenchTaskForCanvas;
        if(runtime.retainPublicResults===retain) delete runtime.retainPublicResults;
        if(runtime.expiredPublicRequest===publicRetry) delete runtime.expiredPublicRequest;
        await chain; };
}
