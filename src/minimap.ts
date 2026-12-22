/**
 * Live in-game minimap rendered with the shared Seoul OSM vector atlas.
 * Uses an offscreen backing canvas (redrawn only when the train moves > ~60px)
 * so per-frame HUD updates during 3D driving stay lightweight.
 */
import {drawAtlasBase,getLoadedAtlas,loadSeoulAtlas,type Box,type SeoulAtlas} from './city.ts'
import {clamp,pointAt,type Line} from './lines.ts'
import {stationName} from './i18n.ts'
import type {Simulation} from './simulation.ts'

const labelFont='"Inter Variable","Noto Sans JP Variable","Malgun Gothic",sans-serif'
const collision=(a:Box,b:Box,space=0)=>a[0]<b[0]+b[2]+space&&a[0]+a[2]+space>b[0]&&a[1]<b[1]+b[3]+space&&a[1]+a[3]+space>b[1]

export class MiniMap {
  private canvas:HTMLCanvasElement
  private backing=document.createElement('canvas')
  private linePath:Path2D
  private atlas:SeoulAtlas|null=getLoadedAtlas()
  private bg?:{px:number;py:number;unit:number;w:number;h:number;dpr:number;hasAtlas:boolean}
  private frameKey=''
  collapsed=false

  constructor(canvas:HTMLCanvasElement,line:Line){
    this.canvas=canvas
    this.linePath=new Path2D()
    for(let i=0;i<line.path.length;i++){
      const [x,y]=line.path[i]
      if(i===0)this.linePath.moveTo(x,y)
      else this.linePath.lineTo(x,y)
    }
    if(!this.atlas){
      void loadSeoulAtlas().then(a=>{
        if(a){this.atlas=a;this.bg=undefined;this.frameKey=''}
      })
    }
  }

  rebind(canvas:HTMLCanvasElement){
    this.canvas=canvas
    this.bg=undefined
    this.frameKey=''
  }

  reset(){
    this.bg=undefined
    this.frameKey=''
  }

  draw(sim:Simulation){
    if(this.collapsed)return
    const canvas=this.canvas
    const w=canvas.clientWidth,h=canvas.clientHeight
    if(!w||!h)return
    const dpr=Math.min(window.devicePixelRatio||1,2)
    const line=sim.course.line
    const chain=sim.course.chainage(sim.position)
    const dir=sim.course.dir
    const at=pointAt(line.path,chain)
    const ahead=pointAt(line.path,clamp(chain+dir*12,0,line.length))
    const target=sim.target.stop
    const here=sim.current.stop

    // Frame both train and next station with comfortable margin
    const dx=Math.max(450,Math.abs(target.x-at.x))
    const dy=Math.max(320,Math.abs(target.y-at.y))
    const availW=Math.max(w*.45,w-58),availH=Math.max(h*.48,h-42)
    const rawUnit=Math.min(.115,w/1720,availW/(dx*1.25),availH/(dy*1.25))
    // Quantize scale gently to avoid constant backing-canvas invalidation
    const unit=Math.round(clamp(rawUnit,.022,.115)*250)/250
    const limit=(v:number,m:number)=>clamp(v,-.42*m/unit,.42*m/unit)
    const px=at.x+limit((target.x-at.x)*.45,availW)
    const py=at.y+limit((target.y-at.y)*.45,availH)

    const key=[w,h,dpr,unit,sim.current.index,sim.target.index,Math.round(px*unit*2),Math.round(py*unit*2),Math.round(at.x*unit*2),Math.round(at.y*unit*2),!!this.atlas].join('/')
    if(key===this.frameKey)return
    this.frameKey=key

    if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){
      canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)
    }
    const c=canvas.getContext('2d',{alpha:false})!
    c.setTransform(dpr,0,0,dpr,0,0)

    // Backing canvas with 68px pan margin
    const margin=68
    const needBg=!this.bg||this.bg.unit!==unit||this.bg.w!==w||this.bg.h!==h||this.bg.dpr!==dpr||
      this.bg.hasAtlas!==!!this.atlas||
      Math.abs(px-this.bg.px)*unit>margin-4||Math.abs(py-this.bg.py)*unit>margin-4
    if(needBg){
      this.bg={px,py,unit,w,h,dpr,hasAtlas:!!this.atlas}
      const W=w+margin*2,H=h+margin*2
      this.backing.width=Math.ceil(W*dpr);this.backing.height=Math.ceil(H*dpr)
      const bc=this.backing.getContext('2d',{alpha:false})!
      bc.setTransform(dpr,0,0,dpr,0,0)
      if(this.atlas){
        drawAtlasBase(bc,this.atlas,W*.5,H*.5,px,py,unit,W,H,{details:false,compact:true})
      }else{
        bc.fillStyle='#0f222d';bc.fillRect(0,0,W,H)
      }
      // Base line casing + muted traveled line
      bc.save()
      bc.translate(W*.5,H*.5);bc.scale(unit,unit);bc.translate(-px,-py)
      bc.lineCap='round';bc.lineJoin='round'
      bc.lineWidth=6.5/unit;bc.strokeStyle='#051822';bc.stroke(this.linePath)
      bc.lineWidth=3.2/unit;bc.strokeStyle='#2b7c5a';bc.stroke(this.linePath)
      bc.restore()
    }
    const ox=margin+(px-this.bg!.px)*unit
    const oy=margin+(py-this.bg!.py)*unit
    c.drawImage(this.backing,-ox,-oy,this.backing.width/dpr,this.backing.height/dpr)

    // Highlight active remaining leg from train to destination in vivid Line 2 green
    const remLo=Math.min(chain,dir>0?line.length:0)
    const remHi=Math.max(chain,dir>0?line.length:0)
    if(remHi-remLo>1){
      c.save()
      c.translate(w*.5,h*.5);c.scale(unit,unit);c.translate(-px,-py)
      c.lineCap='round';c.lineJoin='round'
      c.beginPath()
      const startPt=pointAt(line.path,remLo)
      c.moveTo(startPt.x,startPt.y)
      for(const [lx,ly,ld] of line.path){
        if(ld>remLo&&ld<remHi)c.lineTo(lx,ly)
      }
      const endPt=pointAt(line.path,remHi)
      c.lineTo(endPt.x,endPt.y)
      c.lineWidth=3.6/unit;c.strokeStyle='#3af096';c.stroke()
      c.restore()
    }

    const sx=(x:number)=>(x-px)*unit+w*.5
    const sy=(y:number)=>(y-py)*unit+h*.5
    const tx=sx(at.x),ty=sy(at.y)
    const ax=sx(ahead.x),ay=sy(ahead.y)

    // Stations in view
    const nearby:{u:number;v:number;name:string;weight:number}[]=[]
    const seen=new Set<string>()
    for(const st of line.stops){
      if(seen.has(st.code))continue
      seen.add(st.code)
      const u=sx(st.x),v=sy(st.y)
      if(u<-10||u>w+10||v<-10||v>h+10)continue
      const weight=st.code===target.code?6:st.code===here.code?5:1
      nearby.push({u,v,name:stationName(st),weight})
    }
    for(const {u,v,weight} of nearby){
      const r=weight>=5?4.2:3.1
      c.beginPath();c.arc(u,v,r+1.2,0,Math.PI*2);c.fillStyle='#062224';c.fill()
      c.beginPath();c.arc(u,v,r,0,Math.PI*2);c.fillStyle=weight===6?'#88ffc8':weight===5?'#ffffff':'#45b988';c.fill()
      if(weight===6){
        c.beginPath();c.arc(u,v,r*.45,0,Math.PI*2);c.fillStyle='#008f53';c.fill()
      }
    }

    // Blocked areas: train icon, corner badges (N, fold, expand)
    const blocked:Box[]=[
      [tx-13,ty-13,26,26],
      [w-24,0,24,26],
      [0,h-18,86,18],
      [w-28,h-28,28,28]
    ]
    const dotBoxes:Box[]=nearby.map(q=>[q.u-4,q.v-4,8,8])
    const fits=(b:Box)=>b[0]>=2&&b[1]>=3&&b[0]+b[2]<=w-2&&b[1]+b[3]<=h-2&&
      !blocked.some(r=>collision(r,b,2))&&!dotBoxes.some(r=>collision(r,b,1))

    // Station labels (target & current prioritized)
    c.textAlign='center';c.textBaseline='middle';c.lineJoin='round'
    const fs=w<180?10:11
    for(const {u,v,weight,name} of nearby.sort((a,b)=>b.weight-a.weight)){
      c.font=(weight>=5?'700 ':'550 ')+fs+'px '+labelFont
      const tw=c.measureText(name).width+6,th=fs+4
      const side=u<w*.5?1:-1
      const gap=weight>=5?10:7
      const opts:[number,number][]=[
        [side*(gap+tw/2),0],[-side*(gap+tw/2),0],[0,-gap-th/2],[0,gap+th/2],
        [side*(tw/2+4),-th],[side*(tw/2+4),th],[-side*(tw/2+4),-th],[-side*(tw/2+4),th]
      ]
      for(const [dxo,dyo] of opts){
        const cx=u+dxo,cy=v+dyo
        const box:Box=[cx-tw/2,cy-th/2,tw,th]
        if(!fits(box))continue
        c.lineWidth=3.2;c.strokeStyle='#081c26';c.strokeText(name,cx,cy)
        c.fillStyle=weight===6?'#85ffc6':weight===5?'#ffffff':'#bfd5df'
        c.fillText(name,cx,cy)
        blocked.push(box)
        break
      }
    }

    // Up to 2 river/bridge/park labels
    if(this.atlas){
      let placed=0
      c.font='500 9.5px '+labelFont
      for(const [kind,lx,ly,label] of this.atlas.miniPlaces){
        if(placed>=2)break
        const u=sx(lx),v=sy(ly)
        if(u<14||u>w-14||v<14||v>h-14)continue
        const text=kind==='han'?'한 강':label
        const tw=c.measureText(text).width+6,th=12
        const box:Box=[u-tw/2,v-th/2,tw,th]
        if(!fits(box))continue
        c.lineWidth=2.6;c.strokeStyle='#0e2836';c.strokeText(text,u,v)
        c.fillStyle=kind==='han'?'#6db3d6':kind==='span'?'#9ad5e0':'#73aa9b'
        c.fillText(text,u,v)
        blocked.push(box);placed++
      }
    }

    // North-up heading arrow at real-time train position
    c.save()
    c.translate(tx,ty)
    c.rotate(Math.atan2(ax-tx,ty-ay))
    c.beginPath();c.arc(0,0,12,0,Math.PI*2);c.fillStyle='#ffbf4d30';c.fill()
    c.beginPath();c.arc(0,0,8.2,0,Math.PI*2);c.fillStyle='#0d1e2b';c.fill()
    c.beginPath();c.arc(0,0,6.6,0,Math.PI*2);c.fillStyle='#ffce69';c.fill()
    c.beginPath();c.moveTo(0,-5);c.lineTo(4,4);c.lineTo(0,2.2);c.lineTo(-4,4);c.closePath()
    c.fillStyle='#102630';c.fill()
    c.restore()
  }
}
