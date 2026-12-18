import {smooth} from './course.js'
import {crests} from './crests.js'

// A 168 by 138 pixel woodcut. All strokes land on whole pixels, including
// the three falling seals and the lid as it turns on its rear hinge.
export function treasure(canvas){
 const p=canvas.getContext('2d'),round=Math.round,pi=Math.PI
 const dot=(x,y,w=1,h=1,white=true)=>{
   p.fillStyle=white?'#fff':'#000'
   p.fillRect(round(x),round(y),round(w),round(h))
 }
 const line=(a,b,x,y,ink=true)=>{
   const n=Math.max(1,Math.ceil(Math.max(Math.abs(x-a),Math.abs(y-b))))
   for(let i=0;i<=n;i++)dot(a+(x-a)*i/n,b+(y-b)*i/n,1,1,ink)
 }
 const disc=(x,y,r,ink=true,sy=1)=>{
   const rows=round(r*sy)
   for(let j=-rows;j<=rows;j++){
     const w=round(r*Math.sqrt(Math.max(0,1-(j/(r*sy))**2)))
     dot(x-w,y+j,2*w+1,1,ink)
   }
 }
 function glint(x,y,n){
   dot(x-n,y,n*2+1);dot(x,y-n,1,n*2+1)
   if(n>=3)dot(x-1,y-1,3,3)
 }
 function seal(x,y){
   disc(x,y,10,false);disc(x,y,8);disc(x,y,7,false);disc(x,y,6)
   disc(x,y-2,2,false);dot(x-1,y-1,3,5,false);dot(x-2,y+3,5,1,false)
 }
 function brass(x,y,h){
   dot(x-1,y,9,h,false);dot(x,y,7,h);dot(x+5,y,1,h,false)
   for(let i=3;i<h-1;i+=7)dot(x+2,y+i,2,2,false)
 }
 function coffer(lift){
   // Oak planks and two feet set in a shallow bed of shingle.
   disc(84,127,61,false,.103)
   for(let i=0;i<43;i++)dot(26+(i*53)%116,127+(i*23)%7,(i%3)+1)
   for(const x of [39,113]){
     dot(x-2,120,18,9,false);dot(x,122,14,5);dot(x+1,124,12,2,false)
   }
   dot(31,86,106,39,false);dot(33,89,102,34);dot(35,91,98,30,false)
   for(let i=0;i<3;i++){
     const y=102+i*7
     dot(36,y,96,1)
     for(let j=0;j<11;j++)dot(37+(j*31+17*i)%85,y+2+j%3,1+j%6)
   }
   for(const x of [37,124])brass(x,96,25)
   dot(34,118,100,3);dot(36,119,96,1,false)
   // Raised lid, with an inset inner lining.
   const top=round(70-23*lift),edge=round(96-13*lift)
   for(let y=top;y<=edge;y++){
     const w=round(52-Math.max(0,(top+9-y))**2*.125)
     dot(83-w,y,2*w+2,1,false)
     dot(85-w,y,2*w-2,1)
     if(y>top+2&&y<edge-2)dot(86-w,y,2*w-4,1,false)
   }
   if(lift<.48){
     for(let j=1;j<4;j++){
       dot(37,top+2+5*j,94)
       for(let i=0;i<13;i++)dot(40+(i*11+j*43)%81,top+3+5*j+i%3,2+i%5)
     }
     for(const x of [39,122])brass(x,top+3,edge-top-3)
     dot(48,top+2,71,2)
   }else{
     for(let j=0;j<4;j++){
       dot(40+j,top+5+j,89-j*2)
       dot(39+j,top+5,1,edge-top-7)
       dot(126+j,top+5,1,edge-top-7)
     }
     for(let i=0;i<8;i++)line(43+i*9,top+10,49+i*9,edge-2)
   }
   if(lift>0){
     dot(34,edge,100,97-edge,false)
     for(let i=0;i<60*lift;i++){
       const x=41+i*41%87,y=round(94-((i*19+i*i*9)%13)*lift)
       disc(x,y,4,false,.63);disc(x,y,3,true,.63);dot(x-1,y,3,1,false)
     }
   }
   dot(33,95,102,4);dot(36,96,96,1,false)
   for(const x of [53,84,115]){
     dot(x-4,95,9,15,false);dot(x-3,96,7,13)
     dot(x-2,98,5,9,false);dot(x-1,101,3)
   }
 }
 function prize(index,progress,t){
   const y=round(86-progress*46+Math.sin(3*t)*1.4)
   const r=round(21*progress)
   if(r<1)return
   disc(84,y,r+4,false);disc(84,y,r+2);disc(84,y,r+1,false);disc(84,y,r)
   if(progress<.99)return
   for(let j=0;j<16;j++){
     const a=j*pi/8
     dot(84+round(19*Math.cos(a)),y+round(19*Math.sin(a)),1,1,false)
   }
   // The account reward is a five-hour refill. Offline previews use sail marks.
   const rows=index<0?[
    '#######..##....','#######..##....','##.......##....','##.......##....',
    '######...##.##.','#######..######','.....##..###.##','.....##..##..##',
    '.....##..##..##','##...##..##..##','#######..##..##','.#####...##..##'
   ]:crests[index][1]
   rows.forEach((row,j)=>{
     for(let i=0;i<row.length;i++)if(row[i]==='#')dot(69+i*2,y-13+j*2,2,2,false)
   })
 }
 return function draw({taps,age,mark},clock,reduced){
   p.clearRect(0,0,168,138)
   const open=taps===3?age-.22:-1
   const lift=smooth(open/.51)
   const pop=smooth((open-.16)/.74)
   const impact=taps>0?Math.max(0,1-age/.21):0
   const shake=round(impact*(2+taps)*Math.sin(79*age))
   // Thin rays cast on the beach from the open chest.
   if(lift>0){
     for(let i=0;i<=24;i++){
       const a=.18+i*(pi-.36)/24
       const r=(56+17*Math.sin(i*4.5+clock*2))*lift+14
       const h=(i%3===0?3:1)
       const x=84+Math.cos(a)*r,y=86-Math.sin(a)*r
       line(84,86,x,y,false)
       for(let k=1;k<=h;k++)line(84+k,86,x+1,y)
     }
   }
   p.save();p.translate(shake,round(-impact*2))
   coffer(lift)
   for(const [j,x] of [53,115,84].entries()){
     if(j>=taps)seal(x,103)
     else if(j===taps-1&&age<.38){
       const dx=(j===0?-1:1)*(9+14*j)*age*3
       seal(x+dx,103-69*age+491*age*age)
       for(let i=0;i<12;i++){
         const a=pi*i/6,r=7+36*age
         glint(x+r*Math.cos(a),103+r*Math.sin(a),1)
       }
     }
   }
   p.restore()
   if(!reduced){
     for(let i=0;i<(lift>0?21:4);i++){
       const phase=(clock*.8+i*.38)%1
       if(phase>.54)continue
       const x=24+(i*67+15)%122,y=lift>0?84-(i*47%63)-phase*14:80+(i*31%41)
       glint(x,y,round((i%4+2)*Math.sin(phase*pi/.54)))
     }
   }
   if(pop>0)prize(mark,pop,clock)
 }
}
