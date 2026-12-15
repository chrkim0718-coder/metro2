import type {Course,Platform} from '../course.ts'
import {type Network,type Line,type Stop,mainCode} from '../lines.ts'
import {canvasMap,font,latin,type Surfaces} from './materials.ts'
import {displayLine,drawMark,drawOperator} from '../identity.ts'
type Ctx=CanvasRenderingContext2D
const text=(c:Ctx,t:string,x:number,y:number,size:number,col:string,w:number,align:CanvasTextAlign='center',weight=700,en=false)=>{
  c.fillStyle=col;c.font=weight+' '+size+'px '+(en?latin:font)
  c.textAlign=align;c.textBaseline='middle';c.fillText(t,x,y,w)
}
function disc(c:Ctx,line:Line,x:number,y:number,r:number,txt:string){
  drawMark(c,txt,x,y,r*.96,line.color)
}
const arrow=(c:Ctx,x:number,y:number,dir:number,size:number,col:string)=>{
  c.save();c.translate(x,y);c.rotate(dir);c.fillStyle=col
  const p= new Path2D('M-1 -.16H.39L0 -.56L.29 -.83L1.04 0L.29 .83L0 .56L.39 .16H-1Z')
  c.scale(size,size);c.fill(p);c.restore()
}
export function signs(kit:Surfaces,c:Course,st:Platform,net:Network,queue?:(()=>string)[]){
  const keys:string[]=[]
  const code=st.stop.code,line=c.line
  const route=displayLine(line.code)
  const dark='#12241c',ivory='#f4f6f0'
  const next=c.stations[st.index+1]?.stop
  const prev=c.stations[st.index-1]?.stop
  const last=c.stations.at(-1)!.stop
  const links=Object.values(net).filter(l=>l.stops.some(s=>s.name===st.stop.name)&&l.code!==line.code)
  const make=(id:string,w:number,h:number,draw:(ctx:Ctx,w:number,h:number)=>void,brightness=.97)=>{
    const key=code+'_'+st.index+'_'+id
    keys.push(key)
    const paint=()=>kit.sign(key,canvasMap(w,h,draw),brightness)
    if(queue)queue.push(paint)
    else paint()
    return key
  }
  const number=st.platform??(c.dir===1?'1':'2')
  const name=make('name',1536,320,(p,w,h)=>{
    const s=st.stop,side=-st.side
    p.fillStyle=ivory;p.fillRect(0,0,w,h)
    p.fillStyle=dark;p.fillRect(0,203,w,118)
    p.fillStyle=line.color;p.fillRect(0,184,w,19)
    disc(p,line,118,94,76,s.code)
    drawOperator(p,line.code,283,72,40)
    text(p,route.operator,283,138,22,dark,161,'center',650)
    text(p,s.name,w/2,75,86,dark,738)
    text(p,s.en,w/2,148,40,dark,738,'center',570,true)
    if(links.length){
      links.slice(0,4).reverse().forEach((l,i)=>disc(p,l,w-55-i*74,96,34,mainCode(l.code)))
    }
    function sideLabel(stop:Stop|undefined,dir:number,major:boolean){
      if(!stop)return
      const x=dir>0?w-147:147,align=dir>0?'right':'left'
      text(p,stop.name,x,240,42,'#fff',485,align,600)
      text(p,stop.en,x,288,25,'#e5ecf4',484,align,540,true)
      disc(p,line,dir>0?w-72:72,260,45,stop.code)
      if(major)arrow(p,w/2+dir*125,261,dir>0?0:Math.PI,44,line.color)
    }
    sideLabel(next,side,true);sideLabel(prev,-side,false)
  })
  const pole=make('column',256,1024,(p,w,h)=>{
    p.fillStyle=dark;p.fillRect(0,0,w,h)
    p.fillStyle=line.color;p.fillRect(0,0,w,34)
    disc(p,line,w/2,151,89,code)
    const size=Math.min(92,595/st.stop.name.length)
    ;[...st.stop.name].forEach((char,i)=>text(p,char,w/2,548+(i-(st.stop.name.length-1)/2)*size,size*.94,'#fff',183))
    text(p,st.stop.en,w/2,920,25,'#fff',232,'center',510,true)
    p.fillStyle=line.color;p.fillRect(0,989,w,35)
  },.71)
  const platform=make('platform',1280,256,(p,w,h)=>{
    p.fillStyle=dark;p.fillRect(0,0,w,h)
    p.fillStyle=line.color;p.fillRect(0,211,w,45);p.fillRect(0,0,174,h)
    text(p,number,87,120,184,'#121c26',150,'center',780,true)
    disc(p,line,279,107,75,line.code)
    const dirKo=c.dir===1?'내선순환':'외선순환'
    const dirEn=c.dir===1?'Inner Loop':'Outer Loop'
    text(p,(next?.name??last.name)+' 방면 ('+dirKo+')',386,69,56,'#fff',842,'left')
    text(p,'For '+(next?.en??last.en)+' ('+dirEn+')',389,156,34,'#d7e4f6',842,'left',490,true)
    text(p,route.name,202,232,29,dark,427,'left',750)
    text(p,route.en,w-25,233,27,dark,544,'right',690,true)
  },1.23)
  const exit=make('exit',1024,256,(p,w,h)=>{
    p.fillStyle='#ffda27';p.fillRect(0,0,w,h)
    arrow(p,101,123,-Math.PI/2,71,'#101219')
    text(p,'나가는 곳',199,86,80,'#101219',310,'left')
    text(p,'Exit',207,192,51,'#101219',270,'left',620,true)
    p.fillStyle='#101219';p.fillRect(475,35,5,186)
    text(p,'개찰구',545,82,74,dark,380,'left')
    text(p,'Ticket Gates',549,181,43,dark,391,'left',520,true)
  },1.18)
  const map=make('map',2048,512,(p,w,h)=>{
    p.fillStyle='#eef1ed';p.fillRect(0,0,w,h)
    p.fillStyle=dark;p.fillRect(0,0,w,88)
    disc(p,line,63,44,36,line.code)
    text(p,route.name,116,42,43,'#fff',430,'left')
    drawOperator(p,line.code,w/2-146,44,34)
    text(p,route.operator,w/2+34,42,35,'#f4f7f5',284,'center',700)
    text(p,route.en,w-39,46,33,'#fff',552,'right',600,true)
    const order=st.side===1?[...c.stations].reverse():c.stations
    const delta=(w-125)/(order.length-1)
    p.fillStyle=line.color;p.fillRect(62,320,w-125,24)
    order.forEach((item,i)=>{
      const x=i*delta+62
      const hot=item.index===st.index
      if(hot){
        p.fillStyle='#e54929';p.beginPath();p.moveTo(x,292);p.lineTo(x-21,268);p.lineTo(x+21,268);p.fill()
      }
      const size=Math.min(31,143/item.stop.name.length)
      ;[...item.stop.name].forEach((a,k)=>text(p,a,x,138+k*size,size,hot?'#b72718':'#101923',delta-4))
      disc(p,line,x,331,Math.min(34,delta*.4),item.stop.code)
      const options=Object.values(net).filter(l=>l.stops.some(s=>s.name===item.stop.name)&&l.code!==line.code&&l.code!=='Mb')
      options.slice(0,3).forEach((l,k)=>disc(p,l,x,392+k*43,20,l.code))
    })
  },.79)
  const led=make('led',1024,256,(p,w,h)=>{
    p.fillStyle='#060b0b';p.fillRect(0,0,w,h)
    text(p,'이번 열차',22,62,48,'#de8131',160,'left')
    text(p,c.dir===1?'내선순환':'외선순환',205,62,54,'#50e298',271,'left')
    text(p,(next?.name??last.name)+' 방면',750,62,55,'#f99730',503)
    text(p,c.dir===1?'Inner Loop':'Outer Loop',208,168,45,'#73d898',266,'left',570,true)
    text(p,next?.en??last.en,753,167,47,'#de8131',497,'center',580,true)
    for(let i=0;i<h;i+=5){p.fillStyle='#0008';p.fillRect(0,i,w,1.4)}
    for(let i=0;i<w;i+=5){p.fillStyle='#0006';p.fillRect(i,0,1,h)}
  },1.8)
  const stopBoard=(p:Ctx,w:number,h:number)=>{
    p.fillStyle='#f4f4e9';p.fillRect(0,0,w,h)
    p.fillStyle='#18202c';p.fillRect(5,5,246,246)
    text(p,'정지',128,74,95,'#f2f1e9',213)
    text(p,'STOP',128,169,66,'#f2f1e9',215,'center',800,true)
    p.fillStyle=line.color;p.fillRect(0,214,256,42)
  }
  const stop=make('stop',256,256,stopBoard,.74)
  const refreshLanguage=()=>{
    // Queued signs pick up the current language when first painted.
    if(!kit.has(stop))return
    const texture=kit.material(stop).map!
    const canvas=texture.image as HTMLCanvasElement
    stopBoard(canvas.getContext('2d')!,canvas.width,canvas.height)
    texture.needsUpdate=true
  }
  const car=make('car',512,160,(p,w,h)=>{
    p.fillStyle=dark;p.fillRect(0,0,w,h)
    p.fillStyle=line.color;p.fillRect(0,0,100,h)
    text(p,'1',48,78,108,'#161a22',84)
    text(p,'호차 · 교통약자석',121,57,38,'#fff',358,'left')
    text(p,'Car 1   Priority Seats',125,113,27,'#d2dfed',344,'left',540,true)
  },.72)
  const operator=make('operator',640,174,(p,w,h)=>{
    p.fillStyle='#f5f5f0';p.fillRect(0,0,w,h)
    drawOperator(p,line.code,87,h/2,72)
    text(p,route.operator,393,63,63,dark,403,'center',760)
    text(p,route.operatorEn,393,128,32,dark,404,'center',580,true)
    for(const px of [10,w-10])for(const py of [10,h-10]){
      p.fillStyle='#788088';p.beginPath();p.arc(px,py,4,0,Math.PI*2);p.fill()
    }
  },.73)
  return {name,pole,platform,exit,map,led,stop,car,operator,refreshLanguage,dispose:()=>kit.remove(keys)}
}
