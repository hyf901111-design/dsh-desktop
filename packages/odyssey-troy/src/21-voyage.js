// Screen-space HUD is deliberately separate from the physical world.
const $ = id => document.getElementById(id)
const V = THREE.Vector3
const MAT = {}, CAM = {yaw:PI/4, elev:38*PI/180, x:0, z:0, zoom:1, tx:0,tz:0,tzoom:1,free:false}
const G = {phase:'play',t:0,paused:false,speed:1,auto:true,chapter:0,menu:null}
// Each chapter is told by the same Trojan captain. A won skirmish can
// save people and time without changing the fall of the city.
const VOYAGE = [
 {name:'兵临城下',place:'西城墙',goal:'守住西墙',boss:'攻城队长',moon:0xf4cba6,earth:0x906044,grass:0x948455,rock:0x815e49,road:0xc39a65,sea:0x265876,
  story:'围城第十年，希腊人把一匹巨大的木马推向西墙。你是特洛伊守将，率蓝盾卫队迎战。',
  entry:'一轮又一轮箭雨过后，红衣军终于退去。木马孤零零地留在城下。我们以为他们败了，谁也没听见木板后面压低的呼吸。',
  cues:[[0,''],[3.5,'守住西墙。']],
  end:'敌军败退，留下了木马。',fail:'希腊军攻破了西墙。'},
 {name:'木马藏兵',place:'神庙广场',goal:'守住警钟',boss:'突击队长',moon:0xaec5ff,earth:0x51494e,grass:0x535c6c,rock:0x575570,road:0xb6a88b,sea:0x18233e,
  story:'特洛伊人把木马当成战利品，合力拉进城。卡珊德拉警告我们，马腹里有人。欢呼声淹没了她的声音。',
  entry:'夜深了，木马腹侧翻开一道暗门。奥德修斯顺着绳梯落地，派人去砍钟绳。我把蓝盾卫队调到广场，直到钟声传遍全城。',
  cues:[[0,'战利品。'],[2.35,''],[5.5,'入夜。'],[7.3,'']],
  end:'警钟响起，伏兵奔向河谷。',fail:'钟绳被斩断了。'},
 {name:'三桥夜战',place:'河谷',goal:'守住桥头',boss:'渡河先锋',moon:0x91e4f2,earth:0x404e46,grass:0x467859,rock:0x52667a,road:0x99704a,sea:0x186977,
  story:'伏兵沿河谷抄近路，想抢在报信的人之前抵达城门。三座木桥是他们穿过峡谷的必经之地。',
  entry:'我们在两岸架起箭楼。最后一名信使过桥时，海上亮起了火光。希腊人的船根本没走远。城里还有另一队伏兵。',
  cues:[[0,''],[2.75,'截住伏兵。']],
  end:'信使过了桥。海上，敌舰折返。',fail:'桥头失守。'},
 {name:'长街风雨',place:'陶匠街',goal:'守住街口',boss:'追兵队长',moon:0x829dde,earth:0x52404a,grass:0x605366,rock:0x695660,road:0xad8873,sea:0x172a4a,
  story:'雨落在陶匠街的棚顶。警钟唤醒的百姓挤满集市。我们得把追兵挡在街口，给他们让出一条路。',
  entry:'陶匠砸开了自家的后墙。邻居们从那里穿过，赶往东边的旧水道。一名哨兵跑来说，奥德修斯已经从排水沟绕到了斯开亚门后。',
  cues:[[0,''],[3.1,'让百姓先走。']],
  end:'伏兵绕过街垒，摸到了门闩。',fail:'追兵封死了街口。'},
 {name:'城破之夜',place:'斯开亚门',goal:'掩护撤离',boss:'近卫队长',moon:0xd6b0a9,earth:0x664136,grass:0x654437,rock:0x70514a,road:0xb58264,sea:0x321d2b,
  story:'金甲统帅在城外等候。奥德修斯抽出门闩，厚重的城门缓缓敞开。',
  entry:'统帅举剑，希腊军长驱直入，沿街杀人放火。特洛伊陷落了。我们在旧水道前排起最后一列盾墙，身后还有二十户人家。',
  cues:[[0,''],[18.35,'守住最后的退路。']],
  end:'天亮时，河岸上有人开始点名。',fail:'最后的退路被切断了。'}
]
const towers=[
 {name:'阿波罗箭楼',short:'箭楼',cost:70,reach:6.7,hit:11,delay:.72,desc:'连射火箭，优先追击前锋。'},
 {name:'火神石弩',short:'石弩',cost:115,reach:7.7,hit:32,delay:2.45,desc:'投出火石，轰击成群的敌人。'},
 {name:'宙斯雷坛',short:'雷坛',cost:110,reach:5.9,hit:14,delay:1.35,desc:'闪电在敌军间跳跃。'},
 {name:'特洛伊卫所',short:'卫所',cost:85,reach:4.3,hit:9,delay:.9,desc:'派出盾卫，减速并刺击敌人。'}
]
const creatures=[
 {name:'巡兵',hp:51,v:1.76,bounty:6},
 {name:'重盾兵',hp:112,v:1.22,bounty:10},
 {name:'斥候',hp:50,v:2.69,bounty:7},
 {name:'破门锤兵',hp:185,v:1.24,bounty:13},
 {name:'执炬兵',hp:87,v:1.93,bounty:8}
]
const chapters=['一','二','三','四','五']
const opening=[0,4,2,1,4]
const bosses=[1,4,3,1,3]
const radius=p=>towers[p.kind].reach+p.level*.42
const power=p=>Math.round(towers[p.kind].hit*[1,1.72,2.65][p.level])
const price=p=>Math.round(towers[p.kind].cost*[1.16,1.65][p.level])
function remember(key,value){
 try { if(value!==undefined)localStorage.setItem('beacon.v1.'+key,String(value)); return localStorage.getItem('beacon.v1.'+key) } catch {return null}
}
const won=new Set((remember('troy.walls')||'').split(',').filter(Boolean).map(Number))
const islandSize=13.25
const stone=C(0xd8b891), bone=C(0xf9dfb3), basalt=C(0x574744), dark=C(0x231e25), brass=C(0xecad4f), bronze=C(0x9b6236), red=C(0xbc2b21), wood=C(0x623821), leather=C(0x42231c), blue=C(0x4dacf8)
const trojan=C(0x2861ba)
const masonry={l:L_MASON}, metal={l:L_METAL,rough:.34}, timber={l:L_WOOD}
function solid(s,mat=MAT.world,cast=true) {
 const mesh=new THREE.Mesh(s.build(),mat)
 mesh.castShadow=cast;mesh.receiveShadow=true;return mesh
}
function beam(s,a,b,r,col,o={}) {
 const dir=new V().subVectors(new V(...b),new V(...a)), h=dir.length()
 s.cyl(r,h,(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,col,{n:6,l:L_WOOD,...o,q:new THREE.Quaternion().setFromUnitVectors(new V(0,1,0),dir.normalize())})
}
// Mouth from the signed-out client's sherlock-account-avatar.svg.
// Flip SVG's Y axis for the upright banners. The HUD uses the same path.
function traceSmile(p){
 p.moveTo(74.2161,-153.264)
 p.lineTo(102.781,-131)
 p.bezierCurveTo(116.433,-146.778,133.389,-154.333,155.123,-154.333)
 p.bezierCurveTo(176.736,-154.333,198.237,-146.57,211.072,-131)
 p.lineTo(239.699,-153.264)
 p.bezierCurveTo(219.909,-177.272,188.097,-188.23,155.123,-188.23)
 p.bezierCurveTo(122.268,-188.23,94.8081,-177.064,74.2161,-153.264)
 p.closePath()
 return p
}
const smileWidth=239.699-74.2161
const smileMesh=baseGeo('smile',()=>new THREE.ShapeGeometry(traceSmile(new THREE.Shape()),6).center())
function banner(s,x,y,z,w,h,col,angle=0) {
 const t=new Soup()
 t.box(w,h,.05,0,-h*.5,0,col,{l:L_CLOTH,sway:.42})
 for(const k of [-1,1]){
  t.box(.038,h,.025,w*k*.435,-h*.5,.031,brass,{sway:.42})
  t.add(smileMesh,{s:w*.68/smileWidth,p:[0,-h*.48,k*.054],r:[0,k<0?PI:0,0],c:brass,jit:0,sway:.42,emis:.065})
 }
 t.box(w*1.22,.07,.1,0,.02,0,bronze,timber)
 s.merge(t,{p:[x,y,z],ry:angle})
}
function column(s,x,y,z,r,h,broken=false) {
 s.box(r*3,.16,r*3,x,y+.08,z,stone,masonry)
 s.cyl(r*1.33,.18,x,y+.22,z,bone,masonry)
 s.cyl(r,h-.28,x,y+.14+h/2,z,stone,{n:12,l:L_MASON,rt:.84})
 for(let j=0;j<8;j++){
  const a=j*PI/4
  s.cyl(r*.124,h-.27,x+Math.cos(a)*r*.91,y+.14+h/2,z+Math.sin(a)*r*.91,bone,{n:5,l:L_MASON})
 }
 if(!broken) {
  s.cyl(r*1.27,.14,x,y+h,z,stone,masonry)
  s.box(2.9*r,.18,2.9*r,x,y+h+.12,z,bone,masonry)
 }
}
function temple(scale,color) {
 const s=new Soup()
 for(let j=0;j<3;j++)s.box(6-j*.4,.24,4.6-j*.34,0,.12+j*.24,0,stone,masonry)
 for(let i=-1.5;i<=1.5;i++)for(const k of [-1,1])column(s,i*1.39,.72,k*1.38,.234,2.7)
 s.box(3.5,2.44,1.3,0,1.85,0,basalt,masonry)
 s.box(5.42,.39,3.92,0,3.69,0,stone,masonry)
 for(const k of [-1,1]) {
  s.box(3.08,.19,4.43,k*1.41,4.32,0,color,{r:[0,0,-k*.31],l:L_SLATE})
  for(let j=0;j<=14;j++)s.box(3.13,.095,.078,k*1.4,4.43,-2.18+j*.31,bronze,{r:[0,0,-k*.31]})
  s.tri([-2.67*k,3.87,k*1.94],[2.67*k,3.87,k*1.94],[0,4.77,k*1.94],bone,L_MASON,.9)
  banner(s,k*1.42,3.62,1.8,.86,2.05,color)
 }
 return new Soup().merge(s,{s:scale})
}
