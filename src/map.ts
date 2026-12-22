import {City,type Viewport,type Box} from './city.ts'
import {displayCode,drawMark} from './identity.ts'
import {tr,lineName,stationName,isEnglish} from './i18n.ts'
import {branches,clamp,mainCode,mix,pointAt,position,smoothstep,type Journey,type Line,type Network,type Stop,type Vehicle,type Dir} from './lines.ts'
import {getStationMeta,levelLabel,transferLabel} from './station-meta.ts'

export type Pick={line:Line;index:number;train?:Vehicle}
type Hit=Pick&{x:number;y:number;r:number}
type Candidate={line:Line;stop:Stop;index:number;priority:number}
const hubs=new Set('시청 을지로입구 을지로3가 동대문역사문화공원 왕십리 성수 건대입구 강변 잠실 삼성 선릉 강남 교대 사당 서울대입구 신림 구로디지털단지 대림 신도림 영등포구청 당산 합정 홍대입구 신촌 충정로'.split(' '))
const collision=(a:Box,b:Box,space=0)=>a[0]<b[0]+b[2]+space&&a[0]+a[2]+space>b[0]&&a[1]<b[1]+b[3]+space&&a[1]+a[3]+space>b[1]
const inBox=(b:Box,x:number,y:number)=>x>b[0]&&x<b[0]+b[2]&&y>b[1]&&y<b[1]+b[3]
const norm=(n:number)=>Math.round(n*10)/10
const zoomMin=.013,zoomMax=1.28
const labelFont='"Inter Variable","Noto Sans JP Variable","Malgun Gothic",sans-serif'
function stationGlyph(c:CanvasRenderingContext2D,x:number,y:number,r:number){
  c.beginPath()
  c.roundRect(x-r,y-r,2*r,2*r,r*.5)
}

export class RailMap {
  base:HTMLCanvasElement
  overlay:HTMLCanvasElement
  private city:City
  private backing=document.createElement('canvas')
  private bg?:{x:number;y:number;z:number;w:number;h:number;ratio:number;city:boolean;details:boolean;hasAtlas:boolean}
  private v:Viewport={x:0,y:0,z:.08,w:0,h:0,cx:0,cy:0,ratio:1}
  private center={x:0,y:0}
  private selected:Journey
  private network:Network
  private feed:Vehicle[]=[]
  private feedTime=0
  private lines=new Map<Line,Path2D>()
  private candidates:Candidate[]=[]
  private hits:Hit[]=[]
  private trainHits:Hit[]=[]
  private texts:(Box&{hit?:Pick})[]=[]
  private pointers=new Map<number,{x:number;y:number}>()
  private lastTap?:{x:number;y:number;t:number}
  private compactLandscape=false
  private pinWidth=0
  private pinch=0
  private click?:{x:number;y:number}
  private unclean=true
  private paused=false
  private first=true
  private animation?:{from:Viewport;to:{x:number;y:number;z:number};time:number}
  private mark={x:0,y:0}
  private clock=0
  player?:{line:Line;d:number;dir:Dir}
  private countNames=new Map<string,number>()
  private lastHover=''
  trains:'all'|'live'|'off'='all'
  solo=false
  labels=true
  label:HTMLElement
  tooltip:HTMLElement
  onPick:(hit:Pick)=>void=()=>{}
  onStation:(hit:Pick)=>void=()=>{}
  onBlank:()=>void=()=>{}
  get cityVisible(){return this.city.visible}
  set cityVisible(yes:boolean){this.city.visible=yes}
  get detailsVisible(){return this.city.detailsVisible}
  set detailsVisible(yes:boolean){this.city.detailsVisible=yes;this.invalidate()}
  inspectSelected(){
    const s=this.selected
    const p=s.train?pointAt(s.line.path,position(s.train,s.line)):s.line.stops[s.start]
    this.goto(p.x,p.y,.56)
  }
  constructor(host:HTMLElement,network:Network,initial:Journey){
    this.network=network;this.selected=initial
    this.base=host.querySelector('#base-map')!
    this.overlay=host.querySelector('#markers')!
    this.tooltip=host.querySelector('#hover-map')!
    this.label=host.querySelector('#selected-marker')!
    this.city=new City(()=>this.invalidate())
    for(const code of branches){
      const line=network[code],p=new Path2D()
      for(const [x,y] of line.path)p.lineTo(x,y)
      this.lines.set(line,p)
      for(const st of line.stops)this.countNames.set(st.name,(this.countNames.get(st.name)||0)+1)
    }
    for(const line of this.lines.keys())line.stops.forEach((stop,index)=>{
      const count=this.countNames.get(stop.name)!
      const priority=(hubs.has(stop.name)?12:0)+count+(index===0||index===line.stops.length-1?4:0)
      this.candidates.push({line,stop,index,priority})
    })
    new ResizeObserver(()=>this.resize()).observe(host)
    new ResizeObserver(([entry])=>{
      this.pinWidth=entry.contentRect.width
      this.invalidate()
    }).observe(this.label.firstElementChild!)
    this.resize()
    this.input()
    document.fonts.ready.then(()=>this.invalidate())
    this.tick(0)
  }
  private resize(){
    const w=this.base.clientWidth,h=this.base.clientHeight
    if(!w||!h)return
    const v=this.v
    const oldCenter=this.center,wx=v.x+(this.center.x-v.cx)/v.z,wy=v.y+(this.center.y-v.cy)/v.z
    v.ratio=Math.min(2,window.devicePixelRatio||1)
    for(const canvas of [this.base,this.overlay]){
      canvas.width=Math.round(v.ratio*w);canvas.height=Math.round(v.ratio*h)
    }
    v.w=w;v.h=h;v.cx=w/2;v.cy=h/2
    this.compactLandscape=matchMedia('(max-height:524px) and (min-width:540px)').matches
    const mobile=w<740&&!this.compactLandscape
    const inset=mobile?0:this.compactLandscape?clamp(w*.4,264,315):Math.min(423,Math.max(334,w*.28))+16
    this.center={x:w/2+inset*.48,y:mobile?Math.max(122,(h-250)*.5):h*.477}
    if(this.first){this.first=false;this.home(false)}
    else if(this.center.x!==oldCenter.x||this.center.y!==oldCenter.y){
      this.animation=undefined
      this.goto(wx,wy,v.z,false)
    }else this.invalidate()
  }
  setVisible(yes:boolean){this.paused=!yes;if(yes){this.resize();this.invalidate()}}
  setFeed(trains:Vehicle[],time:number){this.feed=trains;this.feedTime=time}
  setJourney(plan:Journey,fly:'none'|'center'|'fit'|'reveal'='none'){
    this.selected=plan
    const s=plan.line.stops[plan.start]
    if(fly==='fit')this.fit(plan.line)
    if(fly==='center')this.goto(s.x,s.y,Math.max(.125,this.v.z))
    if(fly==='reveal'){
      const px=this.xy(s)
      if(px.x<(this.v.w<740?50:438)||px.x>this.v.w-82||px.y<120||px.y>this.v.h-(this.v.w<740?295:120))
        this.goto(s.x,s.y,Math.max(.072,this.v.z))
    }
    this.invalidate()
  }
  refreshLanguage(){this.hideTip();this.invalidate()}
  invalidate(){this.unclean=true}
  showPlayer(line:Line,d:number,dir:Dir){
    const p=pointAt(line.path,d)
    this.player={line,d,dir}
    this.goto(p.x,p.y,Math.max(.178,this.v.z),false)
  }
  home(animate=true){
    const {w,h}=this.v
    const z=w<740?clamp(w/22000,.025,.05):clamp(Math.min((w-322)/21500,h/13500),.032,.085)
    this.goto(1800,4600,z,animate)
  }
  locatePlayer(){
    if(!this.player)return
    const p=pointAt(this.player.line.path,this.player.d)
    this.goto(p.x,p.y,Math.max(this.v.z,.22))
  }
  private drawBacking(c:CanvasRenderingContext2D,v:Viewport){
    const margin=120
    const hasAtlas=!!this.city.loadedAtlas
    const b=this.bg
    const need=!b||b.z!==v.z||b.w!==v.w||b.h!==v.h||b.ratio!==v.ratio||
      b.city!==this.city.visible||b.details!==this.city.detailsVisible||b.hasAtlas!==hasAtlas||
      Math.abs(v.x-b.x)*v.z>margin-4||Math.abs(v.y-b.y)*v.z>margin-4
    if(need){
      this.bg={x:v.x,y:v.y,z:v.z,w:v.w,h:v.h,ratio:v.ratio,city:this.city.visible,details:this.city.detailsVisible,hasAtlas}
      const W=v.w+margin*2,H=v.h+margin*2
      this.backing.width=Math.ceil(W*v.ratio);this.backing.height=Math.ceil(H*v.ratio)
      const bc=this.backing.getContext('2d',{alpha:false})!
      bc.setTransform(v.ratio,0,0,v.ratio,0,0)
      this.city.draw(bc,{x:v.x,y:v.y,z:v.z,w:W,h:H,cx:v.cx+margin,cy:v.cy+margin,ratio:v.ratio},false)
    }
    const ox=margin+(v.x-this.bg!.x)*v.z
    const oy=margin+(v.y-this.bg!.y)*v.z
    c.drawImage(this.backing,-ox,-oy,this.backing.width/v.ratio,this.backing.height/v.ratio)
  }
  private drawProgressOverlay(c:CanvasRenderingContext2D,line:Line,fromD:number,toD:number,width:number,color:string){
    const lo=Math.min(fromD,toD),hi=Math.max(fromD,toD)
    if(hi-lo<1)return
    const p=new Path2D()
    let started=false
    for(const [x,y,d] of line.path){
      if(d<lo||d>hi)continue
      if(!started){const a=pointAt(line.path,lo);p.moveTo(a.x,a.y);started=true}
      p.lineTo(x,y)
    }
    const b=pointAt(line.path,hi)
    if(!started){const a=pointAt(line.path,lo);p.moveTo(a.x,a.y)}
    p.lineTo(b.x,b.y)
    c.lineWidth=width;c.strokeStyle=color;c.stroke(p)
  }
  private goto(x:number,y:number,z:number,animate=true){
    const v=this.v
    z=clamp(z,zoomMin,zoomMax)
    const to={x:x+(v.cx-this.center.x)/z,y:y+(v.cy-this.center.y)/z,z}
    if(animate&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches)
      this.animation={from:{...v},to,time:performance.now()}
    else Object.assign(v,to)
    this.invalidate()
  }
  locate(){
    const plan=this.selected
    const p=plan.train?pointAt(plan.line.path,position(plan.train,plan.line)):plan.line.stops[plan.start]
    this.goto(p.x,p.y,Math.max(this.v.z,.126))
  }
  fit(line?:Line){
    const p=(line?[line]:[...this.lines.keys()]).flatMap(l=>l.path)
    const xs=p.map(a=>a[0]),ys=p.map(a=>a[1])
    const a=Math.min(...xs),b=Math.max(...xs),c=Math.min(...ys),d=Math.max(...ys)
    const w=this.v.w,h=this.v.h,m=w<740&&!this.compactLandscape
    this.goto((a+b)/2,(c+d)/2,Math.min((w-(m?55:Math.min(500,w*.38+95)))/(b-a),(h-(m?350:175))/(d-c)))
  }
  zoom(k:number,sx=this.center.x,sy=this.center.y){
    const v=this.v,old=v.z
    this.animation=undefined
    v.z=clamp(v.z*k,zoomMin,zoomMax)
    v.x+=(sx-v.cx)*(1/old-1/v.z);v.y+=(sy-v.cy)*(1/old-1/v.z)
    this.bound();this.invalidate()
  }
  private bound(){
    this.v.x=clamp(this.v.x,-22000,26000);this.v.y=clamp(this.v.y,-16000,22000)
  }
  private input(){
    const canvas=this.overlay
    const at=(ev:PointerEvent|MouseEvent|WheelEvent)=>{const r=canvas.getBoundingClientRect();return {x:ev.clientX-r.left,y:ev.clientY-r.top}}
    canvas.onwheel=ev=>{
      ev.preventDefault()
      const {x,y}=at(ev)
      this.zoom(Math.exp(-clamp(ev.deltaY*(ev.deltaMode===1?20:1),-400,400)*.00165),x,y)
    }
    canvas.onpointerdown=ev=>{
      const p=at(ev)
      canvas.setPointerCapture(ev.pointerId)
      this.animation=undefined;this.pointers.set(ev.pointerId,p);this.click=p
      this.pinch=0;this.hideTip()
      canvas.style.cursor='grabbing'
    }
    canvas.onpointermove=ev=>{
      const p=at(ev),last=this.pointers.get(ev.pointerId)
      if(!last){this.hover(p.x,p.y);return}
      this.pointers.set(ev.pointerId,p)
      if(this.pointers.size>1){
        this.click=undefined
        const [a,b]=[...this.pointers.values()]
        const dist=Math.hypot(a.x-b.x,a.y-b.y)
        if(this.pinch>0)this.zoom(dist/this.pinch,(a.x+b.x)/2,(a.y+b.y)/2)
        this.pinch=dist
      }else{
        if(this.click&&Math.hypot(this.click.x-p.x,this.click.y-p.y)<4)return
        this.click=undefined
        this.v.x-=(p.x-last.x)/this.v.z;this.v.y-=(p.y-last.y)/this.v.z
        this.bound()
      }
      this.invalidate()
    }
    canvas.onpointerup=ev=>{
      this.pointers.delete(ev.pointerId)
      canvas.style.cursor='grab'
      if(!this.pointers.size){
        this.invalidate()
        const p=this.click;this.click=undefined
        if(p){
          const hit=this.hit(p.x,p.y,ev.pointerType==='touch'?6:1)
          if(hit){
            this.hideTip()
            if(hit.train)this.onPick(hit)
            else this.onStation(hit)
          }else{
            const last=this.lastTap
            if(last&&performance.now()-last.t<370&&Math.hypot(p.x-last.x,p.y-last.y)<20)this.zoom(1.63,p.x,p.y)
            else this.onBlank()
            this.lastTap={...p,t:performance.now()}
          }
        }
      }
    }
    canvas.onpointerleave=()=>this.hideTip()
    canvas.onpointercancel=()=>{this.pointers.clear();this.click=undefined;this.invalidate()}
  }
  private hit(x:number,y:number,extra:number){
    let best:Hit|undefined,score=Infinity
    for(const p of [...this.trainHits,...this.hits]){
      const d=Math.hypot(p.x-x,p.y-y)
      if(d>p.r+extra)continue
      const value=d-(p.train?1:0)-(p.line===this.selected.line?1.5:0)
      if(value<score){best=p;score=value}
    }
    if(best)return best
    return this.texts.find(t=>t.hit&&inBox(t,x,y))?.hit
  }
  private hideTip(){this.lastHover='';this.tooltip.hidden=true}
  private hover(x:number,y:number){
    const hit=this.hit(x,y,2)
    this.overlay.style.cursor=hit?'pointer':'grab'
    if(!hit){this.hideTip();return}
    const {line,index,train}=hit
    const name=lineName(line.code),sep=' · '
    let msg:string
    if(train){
      msg=[name,train.number,train.dir===1?tr('내선순환','Inner Loop'):tr('외선순환','Outer Loop'),tr('운행 중','Active')].join(sep)
    }else{
      const st=line.stops[index]
      const meta=getStationMeta(st.code)
      const parts=[displayCode(st.code),stationName(st)]
      if(meta){
        parts.push(levelLabel(meta.level,isEnglish()))
        if(meta.transfers.length)parts.push((isEnglish()?'Transfer ':'환승 ')+meta.transfers.map(t=>transferLabel(t,isEnglish())).join(', '))
      }else parts.push(name)
      msg=parts.join(sep)
    }
    if(msg!==this.lastHover){
      this.tooltip.textContent=msg;this.tooltip.hidden=false;this.lastHover=msg
    }
    this.tooltip.style.left=clamp(x+13,6,this.v.w-this.tooltip.offsetWidth-12)+'px'
    this.tooltip.style.top=Math.max(y-42,10)+'px'
  }
  private xy(p:{x:number;y:number}){
    const {x,y,z,cx,cy}=this.v
    return {x:cx+(p.x-x)*z,y:cy+(p.y-y)*z}
  }
  private inView(x:number,y:number,pad=20){return x>-pad&&y>-pad&&x<this.v.w+pad&&y<this.v.h+pad}
  private marker(){
    const s=this.selected
    return this.xy(s.train?pointAt(s.line.path,position(s.train,s.line,(Date.now()-this.feedTime)*.001)):s.line.stops[s.start])
  }
  private paint(){
    const v=this.v, c=this.base.getContext('2d',{alpha:false})!
    c.setTransform(v.ratio,0,0,v.ratio,0,0)
    this.drawBacking(c,v)
    const active=this.selected.line
    const isFocus=(line:Line)=>line===active||mainCode(line.code)===mainCode(active.code)
    const z=v.z
    const thickness=clamp(Math.pow(z/.077,.36),.53,2.25)
    const others=[...this.lines.keys()].filter(l=>l!==active)
    const all=[...others,active]
    const alpha=(line:Line)=>isFocus(line)?1:this.solo?.115:.83
    c.save()
    c.translate(v.cx-v.x*z,v.cy-v.y*z);c.scale(z,z);c.lineCap='round';c.lineJoin='round'
    for(const line of all){
      const p=this.lines.get(line)!
      const w=(isFocus(line)?5.3:3.55)*thickness/z
      c.globalAlpha=alpha(line)
      c.lineWidth=w+2.65*thickness/z;c.strokeStyle='#080f18';c.stroke(p)
      if(isFocus(line)&&this.player&&this.player.line===line){
        // Muted traveled portion + bright remaining portion
        c.lineWidth=w;c.strokeStyle='#236e4b';c.stroke(p)
        const targetD=this.player.dir>0?line.length:0
        c.shadowBlur=10*v.ratio;c.shadowColor='#38f09480'
        this.drawProgressOverlay(c,line,this.player.d,targetD,w,'#34e88d')
        c.shadowBlur=0
      }else{
        c.lineWidth=w;c.strokeStyle=line.color
        if(isFocus(line)){
          c.shadowBlur=10*v.ratio;c.shadowColor=line.color+'70'
          c.stroke(p);c.shadowBlur=0
        }else c.stroke(p)
      }
    }
    c.restore()
    this.hits=[];this.texts=[]
    const dots:{x:number;y:number;big:boolean}[]=[]
    for(const line of all){
      if(this.solo&&!isFocus(line))continue
      line.stops.forEach((s,index)=>{
        const {x,y}=this.xy(s)
        if(!this.inView(x,y))return
        this.hits.push({x,y,line,index,r:9})
        const meta=getStationMeta(s.code)
        const isTransfer=(meta?.transfers.length??0)>0
        const big=(isTransfer||this.countNames.get(s.name)!>1||hubs.has(s.name)||index===0||index===line.stops.length-1)
        if(!big&&z<.029&&!isFocus(line))return
        const focus=isFocus(line)
        const size=(big?5.1:3.6)*clamp(thickness,.7,1.4)+(focus?1:0)
        if(!focus&&dots.some(a=>Math.hypot(a.x-x,a.y-y)<4))return
        stationGlyph(c,x,y,size)
        c.fillStyle=big||focus?'#f9fbff':'#17202c';c.fill()
        c.strokeStyle=focus?'#082117':'#0c1219';c.lineWidth=1.7;c.stroke()
        if(!big&&!focus){
          stationGlyph(c,x,y,size-.45);c.lineWidth=1.5;c.strokeStyle=line.color;c.stroke()
        }else if(isTransfer||focus||z>.12){
          stationGlyph(c,x,y,size*.47);c.fillStyle=line.color;c.fill()
        }
        dots.push({x,y,big})
      })
    }
    this.mark=this.marker()
    const markerWidth=Math.max(116,this.pinWidth+10)
    this.texts.push([this.mark.x-markerWidth/2,this.mark.y-69,markerWidth,84])
    if(this.player){
      const p=this.xy(pointAt(this.player.line.path,this.player.d))
      this.texts.push([p.x-40,p.y-53,80,70])
    }
    const order=(a:Candidate)=>a.priority+(a.line===active?11:0)
    const sorted=[...this.candidates].sort((a,b)=>order(b)-order(a))
    const seen=new Set<string>()
    const dotBoxes:Box[]=dots.map(s=>[s.x-5,s.y-5,10,10])
    if(this.labels){
      for(const {line,stop,index,priority} of sorted){
        if(this.solo&&!isFocus(line))continue
        if(seen.has(stop.name))continue
        const {x,y}=this.xy(stop)
        if(!this.inView(x,y,10))continue
        const focus=line===active,big=priority>=10,med=priority>=2
        if(!focus&&z<.037&&!big)continue
        if(!focus&&z<.064&&!med)continue
        if(!big&&z<.027)continue
        const fontSize=(big?14:focus?12.8:med?12:11.4)+(z>.116?1:0)
        c.font=(big||focus?'700 ':'550 ')+fontSize+'px '+labelFont
        const caption=stationName(stop)
        const w=c.measureText(caption).width+3,h=fontSize+3
        const opts:Box[]=[[x+10,y-h/2,w,h],[x-w-10,y-h/2,w,h],[x-w/2,y-h-10,w,h],[x-w/2,y+10,w,h],
          [x+8,y-h-7,w,h],[x-w-8,y-h-7,w,h],[x+8,y+7,w,h],[x-w-8,y+7,w,h]]
        const candidates=opts.filter(b=>!this.texts.some(r=>collision(b,r,5))&&!dotBoxes.some(r=>collision(b,r,1)))
        if(!candidates.length)continue
        const box=candidates.find(([bx,by])=>bx>=0&&by>=0&&bx+w<=v.w&&by+h<=v.h)??candidates[0]
        if(!med&&!focus&&z<.092&&this.texts.some(r=>collision(r,box,14)))continue
        c.textAlign='left';c.textBaseline='middle';c.lineJoin='round'
        c.strokeStyle='#0c1a24';c.lineWidth=4
        c.strokeText(caption,box[0]+1,box[1]+h/2+.5)
        c.fillStyle=big?'#f5f7fa':focus?'#ffdfa0':med?'#cdd6de':'#a3b0bd'
        c.fillText(caption,box[0]+1,box[1]+h/2+.5)
        seen.add(stop.name)
        this.texts.push(Object.assign(box,{hit:{line,index}}))
      }
      // Numbered station exit badges at street zoom
      const exitsShown=this.city.drawExits(c,p=>this.xy(p),z,v.w,v.h,this.texts)
      const exitKey=document.getElementById('exit-key')
      if(exitKey)exitKey.hidden=exitsShown===0
      // Real OSM places (Han River, bridges, mountains, parks, dongs, major roads)
      this.city.drawPlaces(c,p=>this.xy(p),z,v.w,v.h,this.texts,dotBoxes,labelFont)
    }else{
      const exitKey=document.getElementById('exit-key')
      if(exitKey)exitKey.hidden=true
    }
    const m=[10,20,50,100,200,500,1000,2000,5000].find(d=>d*z>49)??5000
    const scale=document.getElementById('scale')
    if(scale){scale.style.width=norm(m*z)+'px';scale.textContent=m>=1000?m/1000+' km':m+' m'}
    this.unclean=false
  }
  private animate(time:number){
    const v=this.v, c=this.overlay.getContext('2d')!,now=Date.now()
    c.setTransform(v.ratio,0,0,v.ratio,0,0);c.clearRect(0,0,v.w,v.h)
    this.trainHits=[]
    const s=this.selected
    const ordered=this.feed.slice().sort((a,b)=>Number(b.line===s.line.code)-Number(a.line===s.line.code)||Number(b.basis==='live')-Number(a.basis==='live'))
    if(this.trains!=='off')for(const t of ordered){
      const line=this.network[t.line]
      if(!line||!line.stops[t.from]||s.train?.id===t.id||t.to!==null&&!line.stops[t.to])continue
      const live=t.basis==='live',focus=t.line===s.line.code
      if(!live&&this.trains==='live'||this.solo&&!focus)continue
      const at=pointAt(line.path,position(t,line,(now-this.feedTime)*.001))
      const p=this.xy(at)
      const angle=at.angle+(t.dir>0?0:Math.PI)
      const offset=v.z>.15?6:live&&t.to===null?8:0
      const x=p.x+Math.sin(angle)*offset,y=p.y-Math.cos(angle)*offset
      if(!this.inView(x,y)||this.texts.some(b=>inBox(b,x,y)))continue
      if(v.z<.045&&!focus)continue
      if(v.z<.11&&!live&&!focus)continue
      if((!focus&&v.z<.09||!live&&!focus)&&t.to===null)continue
      if(this.trainHits.some(h=>Math.hypot(h.x-x,h.y-y)<(focus?17:v.z<.12?47:24)))continue
      if(!focus&&v.z<.13&&!live&&this.hits.some(h=>Math.hypot(h.x-x,h.y-y)<10))continue
      c.save();c.translate(x,y);c.rotate(angle);c.lineJoin='round'
      const scale=focus?1.07:live?1:.87
      c.scale(scale,scale)
      c.beginPath();c.moveTo(8,0);c.lineTo(-5,4.6);c.lineTo(-3,0);c.lineTo(-5,-4.6);c.closePath()
      c.lineWidth=4.4;c.strokeStyle='#0d111a';c.stroke()
      c.fillStyle=live?'#f7fcff':'#11151e';c.fill()
      c.lineWidth=1.65;c.strokeStyle=live?line.color:focus?'#ffc052':line.color;c.stroke()
      c.restore()
      this.trainHits.push({x,y,index:t.from,train:t,line,r:10})
    }
    const {x,y}=this.mark=this.marker()
    let overlaps=false
    const myBtn=document.getElementById('my-train-btn')
    if(myBtn)myBtn.hidden=!this.player
    if(this.player){
      const a=pointAt(this.player.line.path,this.player.d)
      const pos=this.xy(a)
      overlaps=Math.hypot(pos.x-x,pos.y-y)<50
      if(myBtn){
        const away=pos.x<20||pos.y<20||pos.x>v.w-20||pos.y>v.h-20
        const heading=a.angle+(this.player.dir>0?0:Math.PI)+Math.PI/2
        const bearing=away?Math.atan2(pos.x-v.w*.5,v.h*.5-pos.y):heading
        myBtn.classList.toggle('away',away)
        const arrow=myBtn.querySelector<HTMLElement>('i')
        if(arrow)arrow.style.transform=`rotate(${bearing.toFixed(3)}rad)`
      }
      // Draw actual 10-car consist along track curve at street zoom
      const cars=this.player.line.train.count
      if(v.z>=.14&&v.z*cars*20>=30){
        c.save()
        const r=Math.min(5.5,2.2+v.z*1.9),gap=Math.min(1.2,.45+v.z*.65)
        for(let j=0;j<cars;j++){
          const tPos=clamp(this.player.d+((cars-1)/2-j)*20*this.player.dir,0,this.player.line.length)
          const pa=this.xy(pointAt(this.player.line.path,clamp(tPos+9.6,0,this.player.line.length)))
          const pb=this.xy(pointAt(this.player.line.path,clamp(tPos-9.6,0,this.player.line.length)))
          const half=Math.hypot(pb.x-pa.x,pb.y-pa.y)*.5
          if(half<.5)continue
          c.save()
          c.translate((pa.x+pb.x)*.5,(pa.y+pb.y)*.5)
          c.rotate(Math.atan2(pa.y-pb.y,pa.x-pb.x))
          c.fillStyle='#0a1e28'
          c.fillRect(-half-.1,-r-1,2*half+.2,2*r+2)
          c.fillStyle='#52f0ea'
          if(half>gap)c.fillRect(-half+gap,-r,2*(half-gap),2*r)
          c.restore()
        }
        c.restore()
      }
      c.save()
      c.translate(pos.x,pos.y)
      c.shadowColor='#081119';c.shadowBlur=12
      c.fillStyle='#3ddede';c.strokeStyle='#f5ffff';c.lineWidth=2.2
      c.beginPath();c.arc(0,0,13,0,Math.PI*2);c.fill();c.stroke()
      c.shadowBlur=0
      c.fillStyle='#071820';c.fillRect(-37,-49,74,28)
      c.fillStyle='#83fcff';c.textAlign='center';c.textBaseline='middle';c.font='720 12px '+labelFont
      c.fillText(tr('내 열차','Your train'),0,-35)
      c.rotate(a.angle+(this.player.dir>0?0:Math.PI))
      c.fillStyle='#0b2540';c.beginPath();c.moveTo(8,0);c.lineTo(-6,6);c.lineTo(-4,0);c.lineTo(-6,-6);c.fill()
      c.restore()
    }
    const halfWidth=isEnglish()?this.pinWidth/2+8:0
    const needsSpace=y>v.h-(v.w<740&&!this.compactLandscape?500:275)
    const reserve=needsSpace&&x<v.w-54?50:0
    const dx=halfWidth&&x>=0&&x<=v.w?clamp(x,halfWidth,v.w-halfWidth-reserve)-x:0
    this.label.style.transform='translate3d('+norm(x+dx)+'px,'+norm(y)+'px,0)'
    this.label.style.setProperty('--pin-shift',-norm(dx)+'px')
    this.label.hidden=overlaps||!this.inView(x,y,90)
    if(this.label.hidden)return
    const r=13+Math.sin(time*.002)*1.25
    c.shadowColor=s.line.color;c.shadowBlur=15*v.ratio
    stationGlyph(c,x,y,r+3)
    c.fillStyle=s.line.color+'47';c.fill()
    c.shadowBlur=0
    c.beginPath();c.roundRect(x-12,y-12,24,24,5);c.fillStyle='#fff';c.fill()
    drawMark(c,s.line.code,x,y,10.45,s.line.color)
  }
  private tick=(time:number)=>{
    requestAnimationFrame(this.tick)
    if(this.paused||!this.v.w||document.hidden)return
    if(this.animation){
      const a=this.animation,t=smoothstep(0,430,time-a.time)
      this.v.x=mix(a.from.x,a.to.x,t);this.v.y=mix(a.from.y,a.to.y,t);this.v.z=mix(a.from.z,a.to.z,t)
      this.invalidate()
      if(t>=1)this.animation=undefined
    }
    const dirty=this.unclean
    if(dirty)this.paint()
    if(dirty||time-this.clock>65){this.animate(time);this.clock=time}
  }
}
