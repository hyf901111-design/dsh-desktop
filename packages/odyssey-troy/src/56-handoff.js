// The campaign owns chapter choice, persistence and the cut back to defense.
// The night scene is attached only on demand. Both games use the normal DOM,
// so factory controls, keyboard input, fonts and the storage mirror still work.
const defenseRoot=$('defenseRoot'),defenseTheme=$('defenseTheme')
let nightScene=null,nightActive=false,parkedNight=false,priorChapter=0
function enterNight(resume=false){
 if(nightActive)return
 closeMenu()
 cancelAnimationFrame(frameId)
 audio?.suspend()
 priorChapter=G.chapter
 G.chapter=1;G.level=VOYAGE[1];G.cover=false;G.modal=false;G.started=true;G.phase='play'
 nightActive=true;parkedNight=false
 const first=!nightScene
 if(first){
  const root=document.createElement('div')
  root.id='nightScene'
  root.innerHTML=nightMarkup()
  nightScene={root,leave:leaveNight,muted(value){muted=value;remember('muted',+value)}}
 }
 defenseRoot.replaceWith(nightScene.root)
 defenseTheme.media='not all'
 document.body.dataset.scene='2'
 if(first)initNight(nightScene)
 nightScene.enter(resume,remember('muted')==='1')
}
function leaveNight(victory,canResume=false,survivors=[]){
 if(!nightActive)return
 nightActive=false
 nightScene.root.replaceWith(defenseRoot)
 defenseTheme.media='all'
 G.chapter=priorChapter;G.level=VOYAGE[priorChapter]
 resizeRenderer()
 if(victory){
  won.add(VOYAGE[1].id)
  remember('troy.walls',[...won].join(','))
  G.raidSurvivors=survivors
  play(finalChapter)
 }else{
  G.started=true
  G.phase='defeat'
  parkedNight=canResume
  showCover()
 }
 last=performance.now()
 if(!document.hidden){
  if(!muted)audio?.resume()
  frameId=requestAnimationFrame(frame)
 }
}
