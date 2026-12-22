// Original small indexed-color HUD glyphs.
const icons={
 home:'....y/...yyy/..yywyy/.yywwwyy/yywwwwwyy/.wwwwwww/.ww...ww/.ww...ww/.ww...ww',
 fire:'.....r/....yr/...ryr.r/.r.ryyyrr/.rroyyyr/royyyyyyr/ryywwyyyr/roywwywyo/.rowwwyo/..rooyo',
 coin:'...yyy/..ywwwy/.ywooooy/ywooyyooy/ywoyoyooy/ywoyoyooy/ywooyyooy/.yoooooy/..oyyyo/...ooo',
 dead:'..www/awwwwwa/wwwwwww/w..w..w/w..w..w/awwowwa/.awwwa/.w.w.w',
 flag:'awbbbbbbbo/aobbbbbbbo/aobbbbbbbo/aobbbbbbbo/aobbbbbbbo/aobbbbb.bo/aobb....bo/ao.......o/a/a',
 helm:'...bbb/..bbboo/..o..bb/.yyyyy/.ywwwyy/ywyoooyy/yoooyooo/yo..y..o/yo..y..o/o......o',
 scroll:'.wwwwwwy/wyoyyyyo/...ywwy/..ywoooy/..ywwwy/.ywooo/.ywwwy/yyyywyo/oyyyyo',
 horn:'.......y/.....yyo/....ywyo/..yywoyo/..yooyyo/yyooy..y/owwy/.oo',
 pause:'.ww..ww/.ww..ww/.ww..ww/.ww..ww/.ww..ww/.ww..ww/.ww..ww',
 go:'w/ww/www/wwww/wwwww/wwww/www/ww/w',
 music:'....w/...ww..y/..www...y/wwwww.y.y/wwwww.y.y/wwwww.y.y/..www...y/...ww..y/....w',
 mute:'....a/...aa/..aaa.r.r/aaaaa..r/aaaaa.r.r/..aaa/...aa/....a',
 bow:'yo/..y/.a.y/.a..y/.a...y/wwwywwwwy/.a...y/.a..y/.a.y/.ay/yo',
 rock:'...rr/..ryy/..yoa/..aaa/..oa/..o./.o...o/ooooooo/aao..aa/aa...aa',
 bolt:'.....b/....bw/...bwb/..bwwbbb/.bwwwwb/...bwb/..bwb/..bw/.bb',
 guard:'...yyy/.yywbwyy/ywwbbbwwy/ywbwbbbwy/ywbwwbbwy/.ybbwbby/.ywbbbwy/..ywbwy/...yyy'
}
function icon(name){return '<i data-icon="'+name+'"></i>'}
function loadIcons(){
 const ctx=document.createElement('canvas').getContext('2d')
 const color={r:'#d44a20',o:'#a56a2b',y:'#f4b447',w:'#fff0ca',a:'#958d80',b:'#649ced'}
 const css=document.createElement('style')
 for(const [name,design] of Object.entries(icons)){
  const rows=design.split('/'),scale=name==='flag'?3:1
  ctx.canvas.width=Math.max(...rows.map(r=>r.length))*scale;ctx.canvas.height=rows.length*scale
  ctx.scale(scale,scale)
  rows.forEach((row,y)=>[...row].forEach((v,x)=>{if(color[v]){ctx.fillStyle=color[v];ctx.fillRect(x,y,1,1)}}))
  if(name==='flag'){
   ctx.translate(5.5,3)
   ctx.scale(6/smileWidth,-6/smileWidth)
   ctx.translate(-(74.2161+239.699)/2,(131+188.23)/2)
   ctx.fillStyle=color.y
   ctx.fill(traceSmile(new Path2D()))
  }
  css.textContent+='i[data-icon="'+name+'"]{background-image:url('+ctx.canvas.toDataURL()+')}'
 }
 document.head.append(css)
}
function label(id,val){
 const el=$(id)
 if(el.textContent!==String(val))el.textContent=val
}
function markup(id,val){
 const el=$(id)
 if(el.cache!==val){el.innerHTML=val;el.cache=val}
}
// Keep the canvas and the workspace's keyboard and chat controls on the
// same game actions. References expire with the corresponding battlefield.
function mountSites(){
 $('stats').title='城防耐久 · 金币'
 $('sites').replaceChildren(...G.pads.map(p=>{
  const b=document.createElement('button')
  b.onclick=()=>{if(!G.intro&&!G.cover&&!G.modal&&G.phase==='play')showMenu(p)}
  b.onfocus=()=>{G.hover=p}
  b.onblur=()=>{if(G.hover===p)G.hover=null}
  p.button=b
  return b
 }))
}
function accessibleLabel(el,text){
 if(el.getAttribute('aria-label')!==text)el.setAttribute('aria-label',text)
}
function syncSites(){
 for(const p of G.pads){
  const b=p.button,pt=screenPos(p.x,.27,p.z)
  const pos='translate('+Math.round(pt.x)+'px, '+Math.round(pt.y)+'px)'
  if(b.style.transform!==pos)b.style.transform=pos
  const loc=(['左路','中路','右路'][p.lane])+(p.s/p.route.L<.3?'前段':p.s/p.route.L>.7?'后段':'中段')
  const name=p.kind<0?'空地 建造':towers[p.kind].short+' '+(p.level+1)+'级'+(p.stun>G.t?' 暂停攻击':'')
  accessibleLabel(b,(p.id+1)+'号塔位 '+loc+' '+name)
 }
}
function syncHUD(){
 if(G.cover)return
 const c=VOYAGE[G.chapter]
 accessibleLabel($('sound'),muted?'开启音效和音乐':'关闭音效和音乐')
 markup('sound',icon(muted?'mute':'music'))
 const over=G.phase==='clear'||G.phase==='defeat'
 const lost=G.epilogue||G.phase==='defeat'
 const show=over||(G.epilogue&&G.sceneTime>=c.outro-3.74)
 $('gl').classList.toggle('fallen',lost)
 $('battle').classList.toggle('lost',lost)
 $('battle').classList.toggle('ended',over)
 $('ending').hidden=!show
 if(show){
  label('verdict',lost?'特洛伊城已沦陷':'你改变了历史')
  $('outcomeActions').hidden=!over||G.anim-G.ended<(lost?.9:2.56)
 }
 if(over){$('story').hidden=true;$('briefing').hidden=true;return}
 $('briefing').hidden=G.intro||G.t>7.4||G.paused||!!G.selected
 $('battle').classList.toggle('intro',G.intro)
 $('story').toggleAttribute('hidden',!G.intro)
 if(G.intro){
  label('sceneName','第二章 · '+c.faction)
  accessibleLabel($('skip'),'跳过'+c.name+(G.epilogue?'结尾':'开场'))
  const cue=c.cues.findLast(([time])=>G.sceneTime>=time)
  label('caption',G.epilogue?'':cue[1])
  return
 }
 syncSites()
 const status='第'+c.number+'章 '+c.name+' 第'+G.wave+'/5波 '+'城防耐久'+G.lives+' 金币'+G.coins+' 敌军'+G.units.length+' 齐射'+(G.aid>0?'冷却'+Math.ceil(G.aid)+'秒':'就绪')
 accessibleLabel($('pause'),(G.paused?'继续战斗':'暂停战斗')+' · '+status)
 accessibleLabel($('rate'),'速度 '+G.speed+'倍，切至'+(G.speed%3+1)+'倍')
 accessibleLabel($('mode'),G.auto?'托管中，切换手动':'手动中，切换托管')
 accessibleLabel($('wave'),G.gap?'提前迎战 奖励'+Math.ceil(G.gap*4)+'金币':c.goal)
 label('life',G.lives);label('cash',G.coins)
 label('goal',G.gap?'迎战 +'+Math.ceil(G.gap*4):c.goal)
 label('waveNum',G.gap?Math.ceil(G.gap)+'s':G.wave+'/5')
 $('wave').classList.toggle('on',G.gap>0)
 $('mode').classList.toggle('active',G.auto)
 label('modeName',G.auto?'托管':'手动')
 label('rate',G.speed+'x')
 markup('pause',icon(G.paused?'go':'pause'))
 const volley=$('horn'),cooling=G.aid>0
 label('hornLabel',cooling?Math.ceil(G.aid)+'s':'齐射')
 volley.classList.toggle('cooling',cooling)
 const progress=Math.round(360*(1-sat(G.aid/volleyCooldown)))
 if(volley.progress!==progress){
  volley.progress=progress
  volley.style.setProperty('--charged',progress+'deg')
 }
 volley.toggleAttribute('disabled',cooling||G.paused||!G.units.length)
 $('follow').toggleAttribute('hidden',!CAM.free)
 $('paused').toggleAttribute('hidden',!G.paused||!!G.selected||G.modal)
 if(G.selected)positionMenu()
}
function showCover(){
 quietDefense()
 closeMenu()
 LT.shadowsAt=-1
 G.cover=true;G.modal=false
 $('gl').classList.remove('fallen')
 $('layer').hidden=true;$('battle').hidden=true;$('cover').hidden=false
 document.body.dataset.scene='title'
 const resume=parkedNight||G.started&&G.phase==='play'
 label('start',resume?'继续游戏':'开始游戏')
 $('start').onclick=()=>{
  if(parkedNight){enterNight(true);return}
  if(resume){hideCover();G.paused=false;syncHUD()}
  else play(0)
 }
 $('select').onclick=()=>chapterLog()
}
function hideCover(){
 LT.shadowsAt=-1
 document.body.dataset.scene=String(G.chapter+1)
 G.started=true;G.cover=false;$('cover').hidden=true;$('battle').hidden=false
}
function closeMenu(){
 $('menu').hidden=true;G.selected=null;G.preview=null;G.sell=false;G.hover=null
}
function setMode(){if(G.phase!=='play')return;closeMenu();G.auto=!G.auto;G.plan=.3;syncHUD()}
function togglePause(){if(G.phase!=='play'||G.modal)return;G.paused=!G.paused;syncHUD()}
function speed(){if(G.modal||G.phase!=='play')return;G.speed=G.speed%3+1;G.paused=false;syncHUD()}
function positionMenu(){
 const m=$('menu'),p=G.selected, at=screenPos(p.x,.31,p.z)
 const x=clamp(at.x-m.offsetWidth/2,6,innerWidth-m.offsetWidth-6)
 const y=at.y>m.offsetHeight+76?at.y-m.offsetHeight-27:at.y+27
 m.style.left=Math.round(x)+'px';m.style.top=Math.round(clamp(y,5,innerHeight-m.offsetHeight-7))+'px'
 for(const b of m.querySelectorAll('[data-price]'))b.toggleAttribute('disabled',+b.dataset.price>G.coins)
}
function buildChoice(k){
 const p=G.selected
 if(!p||p.kind>=0)return
 if(buy(p,k)){closeMenu();syncHUD()}
 else $('note').textContent='还差 '+(towers[k].cost-G.coins)+' 金币'
}
function showMenu(p){
 G.auto=false;G.selected=p;G.sell=false
 G.preview=null;const m=$('menu');m.hidden=false
 const head='<button class="close" aria-label="关闭">×</button>'
 if(p.kind<0){
  m.innerHTML=head+'<b>在此建造</b><div class="row">'+towers.map((t,i)=>'<button aria-label="建造'+t.name+' '+t.cost+'金币" data-price="'+t.cost+'" data-k="'+i+'">'+icon(['bow','rock','bolt','guard'][i])+'<br>'+t.short+'<small>'+icon('coin')+' '+t.cost+'</small></button>').join('')+'</div><small id="note">选择防御塔</small>'
  for(const b of m.querySelectorAll('[data-k]')){
   const k=+b.dataset.k,t=towers[k]
   b.title=t.desc
   b.onpointerenter=()=>{G.preview=k;$('note').innerHTML='<b>'+t.name+'</b> · '+t.desc}
   b.onclick=()=>buildChoice(k)
  }
 }else{
  const t=towers[p.kind],refund=Math.floor(p.spent*.65)
  m.innerHTML=head+'<b>'+t.name+' · '+(p.level+1)+' 级</b><small>伤害 '+power(p)+' · 射程 '+radius(p).toFixed(1)+'</small><div class="row">'+(p.level<2?'<button id="up" data-price="'+price(p)+'">升级 '+icon('coin')+' '+price(p)+'</button>':'<button disabled>已满级</button>')+'<button id="sell">出售 +'+refund+'</button></div>'
  if($('up'))$('up').onclick=()=>{if(upgrade(p)){closeMenu();syncHUD()}}
  $('sell').onclick=()=>{
   if(!G.sell){G.sell=true;label('sell','确认 +'+refund);return}
   G.coins+=refund;changeTower(p,-1);sfx('gold');closeMenu();syncHUD()
  }
 }
 m.querySelector('.close').onclick=closeMenu;syncHUD()
}
function chapterLog(i=parkedNight||!G.started||G.phase==='idle'?0:G.chapter){
 closeMenu();G.modal=true;$('layer').hidden=false
 const d=$('dialog')
 d.classList.add('campaign')
 d.innerHTML='<button class="close" aria-label="关闭选章">×</button><h1 id="campaignName">'+icon('flag')+' 选择章节</h1>'+
  '<div class="chapters">'+VOYAGE.map((c,j)=>
   '<button data-chapter="'+j+'"><span>0'+(j+1)+'</span><em>'+c.faction+'</em><strong>'+c.name+'</strong>'+(won.has(c.id)?'<b aria-label="已通关">★</b>':'')+'</button>'
  ).join('')+'</div><div id="journal" hidden></div>'+
  '<footer><button id="read" aria-controls="journal" aria-expanded="false">'+icon('scroll')+' 手记</button><span id="objective"></span><button class="on" id="begin"></button></footer>'
 const cards=d.querySelectorAll('[data-chapter]')
 function select(j){
  i=j
  const c=VOYAGE[i]
  for(const [n,b] of cards.entries()){
   b.classList.toggle('active',n===i)
   b.setAttribute('aria-pressed',n===i)
   b.setAttribute('aria-label','第'+VOYAGE[n].number+'章 '+VOYAGE[n].name+' '+VOYAGE[n].faction+(n===i?' 已选中':'')+(won.has(VOYAGE[n].id)?' 已通关':''))
  }
  label('objective',c.goal)
  label('begin',i===0?(parkedNight?'重新潜入':'潜入城中'):i===G.chapter&&G.started&&G.phase==='play'&&!parkedNight?'重新挑战':'进入战场')
  $('journal').innerHTML='<p><strong>'+c.faction+'</strong> · '+c.story+'</p><p>'+c.entry+'</p>'
 }
 for(const [j,b] of cards.entries())b.onclick=()=>select(j)
 d.querySelector('.close').onclick=closeDialog
 $('read').onclick=()=>{
  const journal=$('journal')
  journal.hidden=!journal.hidden
  $('read').setAttribute('aria-expanded',!journal.hidden)
  $('read').classList.toggle('active',!journal.hidden)
  $('read').innerHTML=icon('scroll')+(journal.hidden?' 手记':' 收起')
 }
 $('begin').onclick=()=>play(i)
 select(i);syncHUD()
}
function closeDialog(){
 if(!G.cover&&G.phase!=='play'){showCover();return}
 $('layer').hidden=true;G.modal=false;syncHUD()
}
function finish(win){
 closeMenu()
 G.phase=win?'clear':'defeat';G.modal=false;G.paused=false;G.ended=G.anim
 G.intro=false;G.epilogue=false
 $('layer').hidden=true
 if(win){
  won.add(G.level.id);remember('troy.walls',[...won].join(','))
  homeView()
 }
 sfx(win?'won':'loss')
 syncHUD()
}
function listen(){
 // Title, chapter selection, direct chapter links and a keyboard start all
 // unlock via the originating user gesture. Keep this mixer silent during the night raid.
 for(const type of ['pointerdown','keydown','click'])defenseRoot.addEventListener(type,unlockDefense,true)
 for(const [id,fn] of Object.entries({skip:startDefense,home:showCover,goto:showCover,again:()=>play(finalChapter),wave:callNext,mode:setMode,rate:speed,pause:togglePause,sound,log:()=>chapterLog(),horn,follow:()=>homeView(),out:()=>zoom(.8),in:()=>zoom(1.25)})){
  $(id).onclick=event=>{event.currentTarget.blur();fn()}
 }
 $('layer').onclick=e=>{if(e.target===$('layer'))closeDialog()}
 let drag=null
 const gl=$('gl')
 const locked=()=>G.intro||G.modal||G.cover||G.phase!=='play'
 gl.onpointerdown=e=>{if(locked())return;drag={x:e.clientX,y:e.clientY,x0:CAM.x,z0:CAM.z,moved:false};gl.setPointerCapture(e.pointerId)}
 gl.onpointermove=e=>{
  if(locked()){drag=null;return}
  if(!drag) {
   G.hover=pickSite(e.clientX,e.clientY)
   gl.style.cursor=G.hover?'pointer':'grab';return
  }
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y
  if(Math.hypot(dx,dy)>5)drag.moved=true
  if(!drag.moved)return
  closeMenu();CAM.free=true
  const k=CAM.height/innerHeight*Math.SQRT1_2
  CAM.x=CAM.tx=clamp(drag.x0-(dx+dy/Math.sin(CAM.elev))*k,-islandSize,islandSize)
  CAM.z=CAM.tz=clamp(drag.z0+(dx-dy/Math.sin(CAM.elev))*k,-islandSize,islandSize)
 }
 gl.onpointerup=e=>{
  if(!locked()&&drag&&!drag.moved){
   const p=pickSite(e.clientX,e.clientY)
   if(p&&p!==G.selected)showMenu(p);else closeMenu()
  }
  drag=null
 }
 gl.onpointercancel=()=>drag=null
 gl.onpointerleave=()=>G.hover=null
 gl.onwheel=e=>{e.preventDefault();if(locked())return;zoom(Math.exp(-clamp(e.deltaY,-100,100)*.003),e.clientX,e.clientY)}
 gl.ondblclick=()=>{if(!locked())CAM.free?homeView():zoom(1.6)}
 addEventListener('keydown',e=>{
  if(nightActive||e.metaKey||e.altKey||e.ctrlKey||e.repeat)return
  const k=e.key.toLowerCase()
  if(k==='escape'){
   if(G.modal)closeDialog()
   else if(G.selected)closeMenu()
   else if(!G.cover)showCover()
   return
  }
  if(G.modal||G.cover||G.phase!=='play')return
  if(k===' '&&document.activeElement?.tagName==='BUTTON')return
  if(G.intro){
   if(k===' '){e.preventDefault();startDefense()}
   if(k==='m')sound()
   return
  }
  if(k==='tab'&&(e.shiftKey||document.activeElement?.tagName==='BUTTON'))return
  if(k==='arrowright'||k==='arrowleft'){
   e.preventDefault()
   const n=G.pads.length,delta=k==='arrowright'?1:-1
   G.pads[((G.hover?.id??(delta>0?-1:0))+n+delta)%n].button.focus({preventScroll:true})
   return
  }
  if(k>='1'&&k<='4'&&k.length===1){if(!G.selected&&G.hover)showMenu(G.hover);buildChoice(+k-1);return}
  const action={p:togglePause,c:setMode,l:()=>chapterLog(),h:horn,m:sound,f:()=>homeView(),'0':()=>homeView(),tab:speed,' ':callNext,'+':()=>zoom(1.3),'=':()=>zoom(1.3),'-':()=>zoom(.77),u:()=>$('up')?.click(),x:()=>$('sell')?.click()}[k]
  if(typeof action==='function'){e.preventDefault();action()}
 })
}
