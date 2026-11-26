// The goal driver adds a context message with a durable goalId and round.
// Keep that routing message and private reasoning out of execution history.
export function conversationGoalProgress(flow, nodeStore, runningTurn) {
 const goalContext=key=>{
  const node=nodeStore.get(key)
  return node?.kind==='context'&&node.data?.source?.kind==='goal'
 }
 if(!flow.some(row=>row.kind==='execution'&&row.nodeKeys?.some(goalContext)||row.kind==='node'&&goalContext(row.key)))return flow
 const result=[]
 let carry=[], turn=null, rows=[]
 const isExecution=row=>row.kind==='execution'&&!row.noteTask&&!row.canvasTask
 const publicBlock=blocks=>blocks?.some(block=>block.kind==='image'||block.kind==='text'&&block.text?.trim())
 function summary() {
  const executions=rows.filter(isExecution)
  if(!executions.length)return
  const records=new Map()
  for(const row of rows){
   for(const key of isExecution(row)?row.nodeKeys:row.kind==='node'?[row.key]:[]){
    const node=nodeStore.get(key)
    if(node)records.set(key,node)
   }
  }
  const nodes=[...records.values()]
  if(nodes.some(node=>node.kind==='user'||node.kind==='steering'))return
  const goal=nodes.find(node=>node.kind==='context'&&node.data?.source?.kind==='goal')?.data.source
  if(!goal?.goalId||!Number.isSafeInteger(goal.round)||goal.round<1)return
  const visible=nodes.some(node=>node.kind==='assistant-step'&&publicBlock(node.data?.blocks)||
   node.kind==='turn-error'||node.kind==='turn-max-tokens'||node.kind==='turn-tail'&&
   (publicBlock(node.data?.closing?.blocks)||['error','blocked','aborted','cancelled','max-tokens'].includes(node.location?.turn?.end?.data?.reason?.kind)))
  const details=new Set()
  for(const row of executions)for(const key of row.nodeKeys){
   const node=records.get(key)
   if(node&&(node.kind==='context'?node.data?.source?.kind==='skill-invocation':
     node.kind!=='assistant-step'))details.add(key)
  }
  return {id:goal.goalId,round:goal.round,turn,rows,visible,details:[...details],header:executions.find(row=>row.running)||executions[0]}
 }
 function emit(rounds) {
  if(!rounds.length)return
  const last=rounds.at(-1)
  if(last.visible){
   // Keep intermediate actions on their own side of each public message.
   const actions=new Set(last.details)
   for(const row of last.rows){
    if(!isExecution(row)){if(row.kind!=='node'||!goalContext(row.key))result.push(row);continue}
    const keys=row.nodeKeys.filter(key=>actions.has(key))
    if(keys.length)result.push({...row,nodeKeys:[...new Set(keys)],goalRound:last.round})
   }
   return
  }
  const show=last.turn===runningTurn||rounds.some(round=>round.details.length)
  const header=show?{...last.header,running:last.turn===runningTurn,
   nodeKeys:[...new Set(rounds.flatMap(round=>round.details))],goalRound:last.round}:null
  for(const round of rounds)for(const row of round.rows) {
   if(!isExecution(row)){
    const node=row.kind==='node'&&nodeStore.get(row.key)
    if(!goalContext(row.key)&&(node?.kind!=='turn-tail'||node.data?.closing||round.visible))result.push(row)
   }
   else if(header&&round===last&&row===last.header)result.push(header)
  }
 }
 function flush() {
  if(!rows.length)return
  const next=summary(),prior=carry.at(-1)
  if(!next||next.visible||prior&&(next.id!==prior.id||next.round<=prior.round)) {emit(carry);carry=[]}
  if(!next)result.push(...rows)
  else if(next.visible)emit([next])
  else {carry.push(next);if(next.turn===runningTurn){emit(carry);carry=[]}}
  rows=[]
 }
 for(const row of flow){
  const node=row.kind==='node'&&nodeStore.get(row.key)
  const next=isExecution(row)?row.turn:node?.location?.turn?.turn??node?.data?.turn
  if(!Number.isSafeInteger(next)){flush();emit(carry);carry=[];result.push(row);turn=null;continue}
  if(next!==turn){flush();turn=next}
  rows.push(row)
 }
 flush();emit(carry)
 return result
}
