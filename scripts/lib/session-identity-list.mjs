// A cold transcript only needs to verify the requested identity before inspection.
export function patchColdSessionInspection(source) {
 const before = 'const meta = (await persistence.list()).find((candidate) => candidate.id === sessionId);'
 const marker = '/* ework:targeted-cold-session-inspection */'
 if (source.includes(marker)) return source
 if (source.split(before).length !== 2) throw Error('Cold session inspection anchor drifted')
 return source.replace(before, `${marker}
  const meta = typeof persistence.readStoredIdentity === "function"
    ? await persistence.readStoredIdentity(sessionId)
    : (await persistence.list()).find((candidate) => candidate.id === sessionId);`)
}

// Authorization and activity need current header identity, never a replay of
// every cold conversation. The ordinary list keeps its title/blank semantics.
export function patchSessionIdentityList(source) {
 const listProbe='const { events } = await persistence.readFrom(meta.id, 0, signal);'
 if(!source.includes('/* ework:known-session-list-path */')){
  if(source.split(listProbe).length!==2)throw Error('Cold session probe anchor drifted')
  source=source.replace(listProbe,`/* ework:known-session-list-path */
   const { events } = persistence.readListEvents
    ? await persistence.readListEvents(meta, signal)
    : await persistence.readFrom(meta.id, 0, signal);`)
 }
 const marker='/* ework:session-identity-list:v1 */'
 if(source.includes(marker))return source
 const replace=(a,b)=>{if(source.split(a).length!==2)throw Error('Session identity list anchor drifted: '+a.slice(0,90));source=source.replace(a,b)}
 replace('const sessionListRequestSchema = z$1.object({ cursor: z$1.string().optional() });',
  'const sessionListRequestSchema = z$1.object({ cursor: z$1.string().optional(), identitySessionId: sessionIdSchema.optional(), activitySessionIds: z$1.array(sessionIdSchema).max(128).optional() });')
 replace('async function listVisibleSessionSummaries(signal) {',`${marker}
 async function sessionIdentitySummaries(payload, signal) {
  const {identitySessionId,activitySessionIds}=payload;
  const row=(header,running)=>({sessionId:header.id,updatedAt:header.createdAt,running,blank:false,...sessionListFields(header)});
  const live=id=>ctx.sessions.get(id);
  const running=id=>ctx.agents.get(id)?.status==='running';
  if(activitySessionIds){
   // Existing list rows only; no polling of cold artifacts. The client never
   // applies this response to remote-only catalog entries without local identity.
   return [...new Set(activitySessionIds)].flatMap(id=>{const session=live(id);return session?[row(session.header,running(id))]:[]});
  }
  const items=[], seen=new Set(), persistence=ctx.get('sessionPersistence');
  let id=identitySessionId;
  while(id&&!seen.has(id)&&seen.size<32){
   signal?.throwIfAborted();
   seen.add(id);
   const current=live(id);
   const stored=current?undefined:await persistence?.readStoredIdentity?.(id,signal);
   const header=live(id)?.header??stored;
   if(!header||header.id!==id)break;
   items.push(row(header,running(id)));
   id=header.origin==='subagent'?header.parentSession:undefined;
  }
  return items;
 }
 async function listVisibleSessionSummaries(signal) {`)
 replace('async list(request) {\n\t\t\t\treturn ok(request, { items: await listVisibleSessionSummaries() });','async list(request, signal) {\n\t\t\t\tconst scoped=request.payload.identitySessionId!==undefined||request.payload.activitySessionIds!==undefined;\n\t\t\t\treturn ok(request, { items: scoped ? await sessionIdentitySummaries(request.payload, signal) : await listVisibleSessionSummaries(signal) });')
 return source
}

export function patchSessionCatalogStatus(source) {
 const marker='/* ework:session-catalog-status */'
 if(source.includes(marker))return source
 const replace=(anchor,value)=>{
  if(source.split(anchor).length!==2)throw Error('Session catalog anchor drifted: '+anchor)
  source=source.replace(anchor,value)
 };
 const projection='const { items, current, phase, subagentsByParent, jobsBySession, currentAddress } = this.manager.getListSnapshot();'
 replace(projection,projection.replace('phase,','phase, state,'))
 const publish='\n\t\t\t\t\tphase,\n\t\t\t\t\tsubagentsByParent,'
 replace(publish,publish.replace('phase,','phase, state,'))
 const open='\t\t\topen(id) {\n\t\t\t\tthis.manager.select(id);'
 replace(open,`\t\t\t${marker}
   // A restored selection can be masked until the initial catalog arrives.
   // Navigation that starts during that gap needs the actual selection intent.
   selectionIntent() { return this.manager.selected; }
${open}`)
 return source
}

// Preserve the inventory's project/entry order for both successful rows and errors.
function patchSessionHeaderScan(source) {
 const marker = '/* ework:session-header-projects:v1 */'
 if (source.includes(marker)) return source
 const inventory = source.indexOf('const artifacts = [];')
 const start = source.indexOf('for (const project of await this.listProjectDirs(signal)) {', inventory)
 const end = source.indexOf('return artifacts;', start)
 if (inventory < 0 || start < 0 || end < 0) throw Error('Session header inventory anchor drifted')
 const scan = source.slice(start, end)
 const vanilla = 'for (const dir of await this.listSessionDirs(project, signal)) {'
 const installed = 'const inspect = async dir => {'
 const row = 'if (ids.has(meta.id))'
 const entry = scan.includes(vanilla) ? vanilla : installed
 const header = scan.indexOf(entry)
 const fold = scan.indexOf(row)
 const checked = entry === vanilla ? fold : scan.indexOf('return {meta,path};', header)
 const closed = scan.indexOf('\n\t\t\t\t});', fold)
 if (header < 0 || checked <= header || fold < checked || closed <= fold ||
     !scan.slice(header, checked).includes('await this.assertStoredIdentity(path, meta, void 0, signal);') ||
     !scan.slice(fold, closed).includes('artifacts.push({')) throw Error('Session header validation anchor drifted')
 const inspect = scan.slice(header + entry.length, checked).trim().replaceAll('continue;', 'return;')
 const collect = scan.slice(fold, closed + '\n\t\t\t\t});'.length).trim()
 return source.slice(0, start) + `${marker}
  const inspect = async dir => {
    ${inspect}
    return {meta, path};
  };
  const width = 16;
  const pending = [];
  const flush = async () => {
    const batch = await Promise.allSettled(pending.splice(0).map(inspect));
    for (const result of batch) {
      if (result.status === "rejected") throw result.reason;
      if (!result.value) continue;
      const {meta, path} = result.value;
      ${collect}
    }
  };
  const projects = await this.listProjectDirs(signal);
  for (let offset = 0; offset < projects.length; offset += width) {
    signal?.throwIfAborted();
    const group = projects.slice(offset, offset + width);
    const listings = await Promise.allSettled(group.map(project => this.listSessionDirs(project, signal)));
    for (const listing of listings) {
      if (listing.status === "rejected") {
        // Earlier files and duplicate IDs take precedence over a later directory error.
        await flush();
        throw listing.reason;
      }
      for (const dir of listing.value) {
        pending.push(dir);
        if (pending.length === width) await flush();
      }
    }
  }
  if (pending.length) await flush();
  signal?.throwIfAborted();
  ` + source.slice(end)
}

export function patchStoredSessionIdentity(source){
 const listAnchor='\tasync listArtifacts(signal) {'
 if(!source.includes('/* ework:known-session-list-path */')){
  if(source.split(listAnchor).length!==2)throw Error('Session header listing anchor drifted')
  source=source.replace(listAnchor,`\t/* ework:known-session-list-path */
 async readListEvents(meta, signal){
  // The inventory scan has already validated the id, path and encoding.
  // The prefix reader also verifies the header at the time of this read.
  return this.readPrefix(this.locate(meta).path, meta.id, signal);
 }
${listAnchor}`)
 }
 source=patchSessionHeaderScan(source)
 const marker='/* ework:stored-session-identity:v1 */',anchor='\tasync list(signal) {'
 if(source.includes(marker))return source
 if(source.split(anchor).length!==2)throw Error('Stored session identity anchor drifted')
 return source.replace(anchor,`\t${marker}
 async readStoredIdentity(id, signal){
  signal?.throwIfAborted();
  await this.ensureRootEncoding();
  const path=await this.findLog(id,signal);
  if(path===undefined)return;
  const first=this.compression==='zstd'?await this.readFirstZstdLine(path,signal):await this.readFirstLine(path,signal);
  const meta=first===undefined?undefined:parseHeaderMeta(first);
  if(meta===undefined)return;
  await this.assertStoredIdentity(path,meta,id,signal);
  return meta;
 }
${anchor}`)
}
