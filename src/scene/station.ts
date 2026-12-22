import * as T from 'three'
import {Batch,HALF,PI,tint,random,type ProfilePoint} from './geometry.ts'
import {type Course,type Platform} from '../course.ts'
import {gapAt,gateOfTunnel,isIsland,proportions} from './way.ts'
import {type Network,clamp} from '../lines.ts'
import type {Surfaces} from './materials.ts'
import {signs} from './signs.ts'

const themes:Record<string,[number,number,number,number]>={
 // tile, trim, lower dado, ceiling
 L2:[0xe9f0ec,0x00a84d,0x44574e,0x8d9b95],
 L2S:[0xe5f0ea,0x23b263,0x3c594b,0x8b9b94],
 L2J:[0xe7efec,0x00965e,0x40544e,0x8b9794],
 G:[0xfcefd9,0xffb127,0x5d5954,0xa59f94],M:[0xf3f1ec,0xe32c30,0x7e8285,0xa2aaa9],
 Mb:[0xfff4db,0xce282e,0x8c7e74,0x9e9690],H:[0xe5ebec,0xafbac5,0x61707c,0x738494],
 T:[0xd0e0de,0x1a9dd2,0x486578,0xb8c3c3],C:[0xe7ebd0,0x229d82,0x526b5a,0x99a39d],
 Y:[0xf8efde,0xd9ac60,0x88644c,0xbab5ab],Z:[0xe9e6eb,0x9184cb,0x544967,0x797a8b],
 N:[0xdceae1,0x1aacb5,0x5e7979,0xa8b8b8],F:[0xf4dfc1,0xc88d56,0x775040,0x987e65],
 A:[0xf5e1d5,0xe26560,0x945643,0xa19d95],I:[0xe5eaf0,0x3b77b7,0x364965,0x858d95],
 S:[0xe3eacc,0x96ba48,0x52635c,0x838b88],E:[0xe9ded6,0xb44878,0x574c58,0x777682]
}
type SeoulStyle={
  wall:number;accent:number;dado:number;ceiling:number;floor:number;
  finish:'porcelain'|'tile'|'cement';bulb:number;seat:number
}
// 43개 서울 2호선 본선 역별 고유 건축 스타일 (벽면·상단띠·걸레받이·천장·바닥·마감재·조명 색온도·벤치)
const SEOUL_RAW:Record<string,[number,number,number,number,'porcelain'|'tile'|'cement',-1|0|1,number?]>={
  '201':[0xb1624a,0x924f3a,0xc6c2b9,0x909191,'tile',0],
  '202':[0xcbbf9f,0x9b947e,0xb8b3ac,0xc4ac92,'porcelain',-1],
  '203':[0xebdbbb,0xb29b75,0xbeb9ae,0xcac2b2,'porcelain',0],
  '204':[0xcbd9c9,0x758d80,0xd0cabe,0xa1a197,'tile',1],
  '205':[0xd3d9cf,0x719598,0xb7b7b2,0xc2b49d,'porcelain',0],
  '206':[0xe6d492,0xa3925b,0xb8b4ad,0xd0c7b4,'tile',-1],
  '207':[0xe4d9e4,0x9d899b,0xbab6c0,0xb7b0b7,'porcelain',1],
  '208':[0xe3d9c9,0x787671,0xa9a498,0x858686,'tile',-1],
  '209':[0xe0ca85,0x9e8a54,0xc6c3ba,0xc0b198,'tile',0],
  '210':[0xd4caa5,0xb6ad90,0x6a6d65,0x9e9687,'tile',-1],
  '211':[0xcad4c4,0x00a84d,0x2f5946,0xb5ae99,'porcelain',1],
  '211-1':[0xd8d3c1,0x4a8262,0x5a6258,0xa69e8e,'tile',0],
  '211-2':[0xd4d6cb,0x558468,0x4e5854,0xa9a296,'tile',0],
  '211-3':[0xdfe2d8,0x3c8f64,0xadb5ae,0xbdb8ac,'porcelain',1],
  '211-4':[0xdad8d0,0x1f569c,0xb2b4b0,0xb3aea4,'porcelain',0],
  '212':[0xbfc4b6,0x64695c,0x515452,0xaba59a,'tile',0],
  '213':[0xc9cbc3,0x8d8b76,0x44464a,0xae9e91,'tile',1],
  '214':[0xc7ccbf,0x486d56,0x454549,0xbeb09e,'porcelain',1,0x236046],
  '215':[0xdedbc9,0x9da197,0x6e6960,0xcac0a9,'porcelain',-1,0x506764],
  '216':[0xead8bc,0xd94b82,0xbdb8b7,0xc6b89e,'porcelain',-1],
  '217':[0xe3e1da,0xb4bcbf,0xc4ccd0,0xcdc8c0,'porcelain',1],
  '218':[0xe2dfda,0x774640,0xaea69b,0xa99f90,'porcelain',-1],
  '219':[0xe1ddd1,0x8c6761,0x9fa3a0,0xd6cfc1,'porcelain',0],
  '220':[0xdedbd4,0x454547,0xbeb8a7,0xbba58f,'porcelain',-1],
  '221':[0xabc5b0,0x865047,0xb5b4aa,0xc0ae9c,'tile',0],
  '222':[0xe2e4df,0x4679a8,0xbac1c6,0xb2a69a,'porcelain',1],
  '223':[0xebd492,0xad946d,0xb9ae99,0xc8b893,'tile',-1],
  '224':[0xcdbc91,0xa28f70,0xbcb196,0xa69c90,'porcelain',-1],
  '225':[0xc4c4be,0x8f9191,0xc1beb4,0xada9a2,'porcelain',0],
  '226':[0xd5d4ca,0x829296,0xa6aaa7,0xaaa292,'tile',1],
  '227':[0xc3bcac,0x8c8077,0xaca393,0x92897d,'porcelain',-1],
  '228':[0xdad9cf,0x52635c,0xc0bbb3,0xb5aea2,'porcelain',0],
  '229':[0xe5e6df,0xbec2bc,0xc2c4b9,0xb9b5a6,'porcelain',0],
  '230':[0xe3dbc9,0x979c9e,0xbfb5a1,0xc3b49c,'porcelain',-1],
  '231':[0xe3cfc1,0x847672,0x6e6556,0xbfbfba,'porcelain',0,0x3e5155],
  '232':[0xc1ab91,0x815c47,0x5b5044,0x9d9688,'tile',-1,0x32575a],
  '233':[0xd4c7aa,0x7a7160,0x575655,0xc3b5a4,'tile',0],
  '234':[0xdddcd2,0xa0a3a0,0xb3b4af,0xbab4a9,'tile',0],
  '234-1':[0xdadcd6,0x4c8a6c,0xb4b8b2,0xb5b0a6,'porcelain',0],
  '234-2':[0xdfe2dd,0x2d8a62,0xb6bcb8,0xb9b4aa,'porcelain',1],
  '234-3':[0xdcd8ce,0x648374,0xb0afa8,0xb2aba0,'tile',0],
  '234-4':[0xe2dce6,0x8957a8,0xb4aeb8,0xb4aeb2,'porcelain',1],
  '235':[0xe4e4de,0xb6b8b6,0xbbbcb9,0xb3aea3,'porcelain',1],
  '236':[0xabbccc,0x708393,0xb8b5a7,0xb9ac9f,'porcelain',0],
  '237':[0xb7c4a9,0x467960,0x4b5353,0xb9b4a6,'porcelain',-1],
  '238':[0xd3c6af,0x868989,0xbcae99,0xc4b394,'porcelain',-1],
  '239':[0xe1d0c2,0xd67c62,0xc1b5af,0xd3c3ad,'porcelain',0],
  '240':[0xcebfaa,0x796056,0xaca599,0xa6a198,'tile',-1,0x966b48],
  '241':[0xe2e6df,0x9bb84b,0xc9cbc2,0xc6c1b2,'porcelain',1],
  '242':[0xe0cb8e,0x847046,0x605b55,0xb6a78e,'tile',-1],
  '243':[0xc4ccce,0x7a858e,0x868c90,0xa5a298,'tile',1],
}
const BULBS=[0xffecd0,0xfff9ee,0xe2f6ff]
function seoulStyleFor(code:string):SeoulStyle|undefined{
  const e=SEOUL_RAW[code]
  if(!e)return undefined
  const [wall,accent,ceiling,floor,finish,temp,seat]=e
  return {
    wall,
    accent,
    dado:tint(accent,0.58).getHex(),
    ceiling,
    floor,
    finish,
    bulb:BULBS[temp+1],
    seat:seat??0x737f88,
  }
}
const landmarks:Record<string,number[]>={
  E23:[0x474747,0xb64778,0x121319,0x39393e],
  E06:[0xc1cbc5,0x84bd81,0x385950,0x7d9389],
  E28:[0xc9cbca,0x96374c,0x525957,0x565858],
  G19:[0xe2ca99,0x9b251e,0x4a2721,0x634e42],
  G16:[0xdec9b4,0xb75c32,0x504e44,0x817a6a],
  G15:[0xc1ac99,0xd39b32,0x55352b,0x84796b],
  G11:[0xfcecd2,0xb28a54,0x5b3f2d,0x8c7252],
  G10:[0xffe1b9,0xc77f33,0x635445,0xf3dfbf],
  G09:[0x141618,0xf49523,0x11171b,0x242528],
  G02:[0xcba780,0xa08255,0x473628,0x766457],
  M17:[0xf2dccc,0xb1332e,0x743b33,0xb2a192],
  F16:[0xdbd3c9,0x955a34,0x554838,0x948e85],
  T09:[0xcdd7d9,0x1f94c1,0x475667,0x848890],
  A18:[0xe8d6c8,0xa73b36,0x46201b,0x785c51]
}
export class Station {
  batch:Batch
  slideA:Batch
  slideB:Batch
  steps:Batch
  st:Platform
  labels:ReturnType<typeof signs>
  private readonly side:number
  private readonly t:Course['line']['train']
  private readonly a:number
  private readonly z:number
  private readonly gap:number
  private readonly edge:number
  private readonly floor:number
  private readonly y:number
  private readonly wall:number
  private readonly farWall:number
  private readonly playerWall:number
  private readonly island:boolean
  private readonly c:Course
  private readonly palette:number[]
  private readonly seoulStyle?:SeoulStyle
  private readonly luxury:boolean
  private readonly historic:boolean
  private readonly shibuya:boolean
  private readonly stacked:boolean
  private readonly elevated:boolean
  private readonly metal:boolean
  private readonly seed:number
  private readonly group:T.Group
  private last=0
  private stopCtx?:CanvasRenderingContext2D
  private stopTex?:T.CanvasTexture
  private stopMesh?:T.Mesh
  private lastStopKey=''
  private jobs:(()=>void)[]=[]
  constructor(c:Course,kit:Surfaces,st:Platform,net:Network,scene:T.Scene,renderer?:T.WebGLRenderer){
    this.st=st;this.c=c;this.t=c.line.train
    this.a=st.d-st.half;this.z=st.d+st.half
    this.side=st.side
    this.seed=st.i*23+c.line.code.charCodeAt(0)*31
    this.seoulStyle=seoulStyleFor(st.stop.code)
    this.palette=this.seoulStyle
      ?[this.seoulStyle.wall,this.seoulStyle.accent,this.seoulStyle.dado,this.seoulStyle.ceiling]
      :(landmarks[st.stop.code]??themes[c.line.code])
    this.stacked=st.layout==='stacked'
    this.luxury=['시청','을지로입구','삼성','강남','잠실','홍대입구'].includes(st.stop.name)
    this.historic=['을지로3가','을지로4가','신당','왕십리'].includes(st.stop.name)
    this.shibuya=false
    this.elevated=st.outside
    this.metal=['L2','H','M','Z','E','N','I'].includes(c.line.code)
    this.gap=gapAt(c,st.d)
    this.edge=st.edge
    this.floor=this.t.floor-.026
    this.y=proportions(c).roof+(this.luxury?.46:.18)+(this.shibuya?1.25:0)
    this.island=isIsland(c,st)
    const outer=this.island?2.48:this.edge+clamp(st.width||5.3,4.1,7.7)
    const minTrack=Math.min(0,this.gap),maxTrack=Math.max(0,this.gap)
    this.wall=minTrack-outer
    this.farWall=this.stacked?(st.side>0?this.gap-this.edge:2.45):maxTrack+outer
    this.playerWall=st.side>0?this.farWall:this.wall
    this.batch=new Batch(c,kit,'Station / '+st.stop.name)
    this.slideA=new Batch(c,kit,'Screen doors A');this.slideB=new Batch(c,kit,'Screen doors B')
    this.steps=new Batch(c,kit,'Gap fillers')
    // Stations can switch from porcelain to glazed tile. Decode the three
    // PBR channels on separate frames instead of making the first platform
    // draw upload them along with all the new vertex buffers.
    if(renderer){
      const finish=kit.material(this.wallFinish())
      if(finish instanceof T.MeshStandardMaterial){
        for(const source of [finish.map,finish.normalMap,finish.roughnessMap])
          if(source)this.jobs.push(()=>renderer.initTexture(source))
      }
      const decorative=st.stop.code==='G09'?['street-print','jade-post']:st.stop.code==='G10'?['ochre-post']:[]
      for(const key of decorative)this.jobs.push(()=>renderer.initTexture(kit.material(key).map!))
    }
    const sheets:(()=>string)[]=[]
    this.labels=signs(kit,c,st,net,sheets)
    this.group=new T.Group()
    this.group.name=st.stop.name
    // Canvas text, texture transfer and modelling run in separate frames,
    // well ahead of the platform. Nothing partial enters the visible scene.
    for(const paint of sheets){
      this.jobs.push(()=>{
        const texture=kit.material(paint()).map!
        if(renderer)renderer.initTexture(texture)
      })
    }
    this.jobs.push(()=>this.platform(),()=>this.platformDoors(),()=>this.furniture(),
      ()=>this.canopy(),()=>this.ends())
    for(const b of [this.batch,this.slideA,this.slideB,this.steps])
      this.jobs.push(()=>this.group.add(b.finish().group))
    this.jobs.push(()=>scene.add(this.group))
    if(!renderer)this.prepare(true)
  }
  get pending(){return this.jobs.length>0}
  prepare(immediate=false){
    do{this.jobs.shift()?.()}while(immediate&&this.jobs.length)
  }
  private wallFinish(){
    if(this.seoulStyle)return this.seoulStyle.finish
    return this.luxury?'porcelain':this.historic?'tile':this.metal?'cement':'tile'
  }
  private platform(){
    const {batch:b,a,z,wall,farWall,gap,y,floor:f,st,edge:e}=this
    const [tiles,trim,dark]=this.palette
    const luminous=(d:number)=>{
      const pool=Math.cos((d-st.d)*Math.PI/5.8)**2
      const sideLight=.35+.5*pool
      return (.91+sideLight*.39)*(['G09','G10','E28'].includes(st.stop.code)?1.25:1)
    }
    const apron=(left:number,right:number)=>{
      const floorTint=this.seoulStyle?.floor??0xffffff
      b.sweep('cement',a,z,[[left,-.39,.17],[left,.37,.38],[left+.135,f-.15,.54],[right-.135,f-.15,.54],[right,.37,.38],[right,-.39,.17]],0xa4a39d,2)
      b.sweep('granite',a,z,[[left,f-.16,.55],[left,f],[left+.31,f,.9],[left+1.05,f,1.28],[(left+right)/2,f,1.1],[right-.45,f],[right,f],[right,f-.16,.38]],floorTint,2.12,1.55,undefined,luminous)
      for(const x of [left+.3,right-.3]){
        b.sweep('paint',a,z,[[x-.025,f+.003],[x+.025,f+.003]],0xebe7d6)
      }
      for(const s of [-1,1]){
        const x=s<0?left:right
        if(x===wall||x===farWall)continue
        const mark=x-s*.64
        b.sweep('bumps',a,z,[[mark-.152,f+.014],[mark+.152,f+.014]],0xffffff,.304,2)
        const x2=mark-s*.23
        b.sweep('ribs',a,z,[[x2-.068,f+.011],[x2+.068,f+.011]],0xffffff,.29,2)
        const strip=x-s*.042
        b.sweep('base',a,z,[[strip-.034,f+.005],[strip+.034,f+.005]],0xe3e1d6)
        b.sweep('steel',a,z,[[x+s*.01,.72],[x+s*.01,.77]],0xb3bcc5)
        b.sweep('reflection',a,z,[[x-s*1.27,f+.022],[x-s*2.48,f+.022]],0xe2ebff,1)
        for(let d=a+.3;d<z-.3;d+=.75){
          b.box('rubber',d,x-s*.13,f+.012,.18,.012,.055,0x292f31)
        }
      }
      if(left===wall||right===farWall){
        const x=left===wall?left+1.45:right-1.45
        b.sweep('ribs',a,z,[[x-.15,f+.009],[x+.15,f+.009]],0xfbd484,.3)
      }
    }
    const minTrack=Math.min(0,gap),maxTrack=Math.max(0,gap)
    if(this.island)apron(minTrack+e,maxTrack-e)
    else {apron(wall,minTrack-e);if(!this.stacked)apron(maxTrack+e,farWall)}
    b.sweep('bed',a,z,[[wall,-.41],[farWall,-.41]],0x4f4e4c,2.8)
    const ginza=st.stop.code==='G09',kyobashi=st.stop.code==='G10'
    const wallMat=this.wallFinish()
    for(const [x,sign] of [[wall,1],[farWall,-1]]){
      const high=this.elevated?(this.shibuya?1.68:f+1.63):y
      const finish=this.seoulStyle||landmarks[st.stop.code]?tiles:this.luxury?0xb8c1ce:tiles
      b.sweep(wallMat,a,z,[[x,-.36,.19],[x,.86,.52],[x,1.36,.83],[x,2.7,1.19],[x,high,.53]],finish,b.kit.tile[wallMat],1.6,undefined,luminous)
      const bands=ginza?[[.89,.2,dark],[3.91,.255,trim],[3.73,.052,0x908a7c]]:
        kyobashi?[[f+.11,.22,dark],[3.53,.17,0x795d41],[3.76,.27,0xb6a28a]]:
        this.seoulStyle?[[f+.11,.24,dark],[f+.48,.06,trim],[3.38,.22,trim],[3.56,.04,dark]]:
        [[f+.11,.22,dark],[f+.48,.056,trim],[3.34,.11,trim],[3.5,.03,dark]]
      if(kyobashi)b.sweep('strip',a,z,[[x+.037*sign,3.35],[x+.037*sign,3.53]],0xffb260)
      for(const [height,size,color] of bands){
        if(height<high)b.sweep('paint',a,z,[[x+.022*sign,height-size/2],[x+.022*sign,height+size/2]],color)
      }
      if(this.elevated){
        b.sweep('steel',a,z,[[x,high-.03],[x,high+.065]],0x777f86)
        if(this.shibuya)b.sweep('glass',a,z,[[x,high],[x,5.9]],0xabcfe7)
      }
      const facing=sign*HALF
      // Count the boards that actually exist. A route map, exit or name
      // sign must not consume an advert slot. Opposite walls start two
      // campaigns apart, so the four faces of each pair show all four prints.
      let campaign=(this.seed+(sign===1?0:2))%4,openBays=0
      const posters=(d:number,h:number,inset:number)=>{
        for(const dz of [-.84,.84]){
          b.box('steel',d+dz,x+inset*sign,h,.105,1.59,1.59,0x565d64)
          b.face('ad'+campaign,d+dz,x+(inset+.062)*sign,h,1.47,1.47,facing,tint(0xffffff,.69))
          campaign=(campaign+1)%4
        }
      }
      let index=0
      for(let d=st.d-Math.floor((st.half-3)/4.7)*4.7;d<z-2.06;d+=4.7,index++){
        const isLabel=Math.abs(d-st.d)<1||index%3===1
        if(ginza){
          // A continuous charcoal wall, silver street scenes and discreet
          // joints. Alternating name boards, art and commercial panels.
          const bay=index%6
          if((bay===0||bay===3)&&d+6.74<z){
            b.face('street-print',d+2.35,x+.038*sign,2.26,9.29,2.91,facing)
            b.face('glass',d+2.35,x+.043*sign,2.26,9.29,2.91,facing,0x485667)
          }else if(bay===2||Math.abs(d-st.d)<1||d+2.52>z){
            b.box('steel',d,x+.08*sign,2.48,.127,.846,3.82,0x44494d)
            b.face(this.labels.name,d,x+.151*sign,2.48,3.74,.775,facing)
          }else if(bay===5){
            posters(d,2.48,.068)
          }
          for(const dz of [-.026,2.32])b.box('base',d+dz,x+.047*sign,2.23,.016,3.02,.018,0x18191a)
          continue
        }
        if(!this.elevated){
          const h=2.49
          if(isLabel){
            b.box('steel',d,x+.073*sign,h,.126,.861,3.96,0x333c44)
            b.face(this.labels.name,d,x+.145*sign,h,3.83,.8,facing)
          }else if(index%5===2&&!this.island){
            b.box('paint',d,x+.113*sign,h,.2,1.25,4.64,0x32353d)
            b.face(this.labels.map,d,x+.227*sign,h,4.53,1.13,facing)
          }else{
            posters(d,h,.061)
          }
          b.box('base',d+2.32,x+.023*sign,high/2,.048,high,.029,0x62676b)
          if(this.luxury)b.box('steel',d+2.22,x+.068*sign,high/2,.074,high,.1,0x8a8172)
        }else{
          b.box('steel',d,x+sign*.15,high/2+.66,.17,high+1.4,.14,0x788282)
          if(isLabel){
            b.box('paint',d,x+.21*sign,2.7,.11,.81,3.64,0x1a2025)
            b.face(this.labels.name,d,x+.28*sign,2.7,3.53,.735,facing)
          }else if(openBays++%3===0){
            // Paired clip frames on the column, keeping views between bays.
            for(const dy of [-.5,.5])b.box('steel',d,x+.231*sign,2.58+dy,.062,.069,3.22,0x73797a)
            posters(d,2.58,.317)
          }
        }
      }
    }
  }
  private platformDoors(){
    const {t,st,gap,edge,side,batch:b,floor:f,y}=this
    const width=Math.max(1.96,t.doorWidth+.44)
    const kickH=.20
    const doorTop=f+2.22
    const headerH=.44
    const headerTop=doorTop+headerH
    const ceil=y+.04
    const upperH=Math.max(.3,ceil-headerTop)
    const midBarY=headerTop+upperH*.5
    const stripeY=f+1.15
    const trainHalf=this.c.halfTrain
    const positions:number[]=[]
    for(let i=0;i<t.count;i++){
      const centre=st.d+trainHalf-(i+.5)*t.length
      for(const dz of t.doors){
        const d=centre-dz
        positions.push(d)
        const sill=this.c.bodyEdge(centre,dz,side as 1|-1)
        if(edge-sill>.112){
          const pos=side*(sill+.745)
          this.steps.box('steel',d,pos,f-.014,t.doorWidth+.14,.035,.46,0xb7b6af,side*HALF)
          this.steps.box('paint',d,pos-side*.204,f+.007,t.doorWidth+.136,.012,.044,0xf8bb43,side*HALF)
        }
      }
    }
    positions.sort((a,b)=>a-b)
    const strip=this.palette[1]
    const pattern=(edgeX:number,s:number,animated:boolean)=>{
      const x=edgeX+s*.17
      const hx=x+s*.02
      let cursor=this.a+.32
      // Continuous Korean-style full-height header box and upper transom glass up to the ceiling.
      const transom=(d:number,span:number)=>{
        if(span<=.02)return
        b.box('paint',d,hx,(doorTop+headerTop)*.5,.24,headerH,span,0xdce1e4)
        b.box('rubber',d,hx,doorTop+.02,.23,.04,span,0x33383d)
        b.box('paint',d,hx,doorTop+.10,.252,.075,span,strip)
        b.box('steel',d,hx,headerTop-.02,.25,.04,span,0xa8b0b6)
        b.box('glass',d,x,(headerTop+ceil)*.5,.052,upperH,span,0x8e9aa3)
        b.box('steel',d,x,midBarY,.095,.055,span,0xaeb6bc)
        b.box('steel',d,x,ceil-.045,.19,.09,span,0x8f989f)
      }
      const panel=(first:number,last:number)=>{
        const d=(first+last)/2,l=last-first
        if(l<=.04)return
        const wide=Math.max(.1,l-.05)
        transom(d,l)
        b.box('steel',d,x,f+kickH*.5,.14,kickH,wide,0x9aa3aa)
        b.box('rubber',d,x-s*.065,f+.055,.04,.11,wide,0x3a3f45)
        b.box('glass',d,x,(f+kickH+doorTop)*.5,.052,doorTop-f-kickH,wide,0x8e9aa3)
        b.box('paint',d,x,stripeY,.064,.085,wide,strip)
        for(const o of [-1,1]){
          b.box('steel',d+o*wide*.485,x,(f+ceil)*.5,.15,ceil-f,.095,0xbec5ca)
          b.box('rubber',d+o*wide*.45,x-s*.075,(f+doorTop)*.5,.012,doorTop-f-.1,.02,0x454c52)
        }
        b.box('steel',d,x-s*.09,f+.32,.025,.045,.24,0x727d82)
        if(l>2.3){
          b.box('steel',d,x,(f+ceil)*.5,.105,ceil-f,.055,0xa8b0b6)
        }
      }
      for(let i=0;i<positions.length;i++){
        const d=positions[i]
        panel(cursor,d-width*.5)
        cursor=d+width*.5
        transom(d,width+.02)
        b.box('light',d,hx,doorTop+.27,.26,.065,.28,0xe8a838)
        const leafH=doorTop-f-.03
        for(const o of [-1,1]){
          const leaf=animated?(o<0?this.slideA:this.slideB):b
          const center=d+o*width*.25
          const xx=x+s*.105
          const span=width*.5-.017
          leaf.box('glass',center,xx,(f+kickH+doorTop-.07)*.5,.033,doorTop-f-kickH-.07,span,0x8ebed6)
          leaf.box('steel',center,xx,f+kickH*.5,.05,kickH,span,0x9da5ac)
          leaf.box('paint',center,xx,stripeY,.046,.085,span,strip)
          leaf.box('steel',center,xx,doorTop-.045,.054,.07,span,0x9da5a9)
          leaf.box('rubber',d+o*.015,xx,f+leafH*.5+.01,.045,leafH,.028,0x303438)
          leaf.box('steel',d+o*(width*.5-.026),xx,f+leafH*.5+.01,.052,leafH,.058,0x8c96a0)
          leaf.box('light',center,xx,stripeY+.14,.04,.055,.14,0xe8ece8)
          b.box('paint',d+o*(width*.5+.19),edgeX+s*1.28,f+.015,.61,.01,.066,strip)
        }
        if(i===positions.length-1&&animated)b.face(this.labels.car,d-width*.5-.62,hx-s*.125,doorTop+.285,.86,.267,-s*HALF)
      }
      panel(cursor,this.z-.36)
    }
    pattern(edge*side,side,true)
    if(!this.stacked)pattern(gap-edge*side,-side,false)
  }
  private furniture(){
    const {side:s,batch:b,st,floor:f,y,edge:e,gap,island,playerWall}=this
    const [tiles,trim,dark]=this.palette
    const count=Math.floor((st.half-3)/6.2)
    const center=island?gap/2:(playerWall+s*e)/2
    const column=s*(e+(island?2.5:2.35))
    const theme=(this.seed%5+5)%5
    const ginza=st.stop.code==='G09',kyobashi=st.stop.code==='G10',tochomae=st.stop.code==='E28'
    const round=!ginza&&!kyobashi&&(this.luxury||this.c.line.code==='E'||theme===1)
    const height=y-f
    const start=st.d-count*6.2
    const stairs=st.d-9.5
    for(let i=0;i<count*2+1;i++){
      const d=start+i*6.2
      const nearStair=d>stairs-1.5&&d<stairs+10.4
      const far=gap-column
      for(const x of this.stacked?[column]:[column,far]){
        if(island&&Math.abs(x-column)<1&&x!==column)continue
        if(island&&nearStair&&Math.abs(x-center)<1.25)continue
        const radius=tochomae?.39:.274+(theme===3?.07:0)
        const paint=st.stop.code==='E23'?0x2c2b30:this.luxury?0xc1bab1:this.historic?0x963d2b:tiles
        const delta=x===column?-s:s
        const pole=(h:number,thick:number,extra:number,mat:string,color:number)=>{
          if(round)b.pole(mat,d,x,h,radius+extra,thick,color)
          else b.box(mat,d,x,h,(radius+extra)*2,thick,(radius+extra)*2,color)
        }
        pole(f+height/2,height,0,this.luxury?'steel':'base',paint)
        if(ginza||kyobashi){
          // Layer an anodised reveal, a graded translucent inset and a thin
          // glossy cover. The glass catches the actual station reflections.
          const t=ginza?0xc4e37c:0xffcb79
          pole(f+.12,.24,.014,'steel',0x7d8080)
          pole(y-.11,.22,.012,'steel',0x595551)
          for(const side of [-1,1]){
            for(const off of [-1,1])b.box('steel',d+off*(radius-.025),x+side*radius,f+height*.5,.027,height-.19,.049,0x646360)
            const fx=x+side*(radius+.008)
            const amplitude=ginza?.21:.46
            b.sweep('light',d-radius+.042,d+radius-.042,[[fx,f+.234,1.37],[fx,f+.6,.52],[fx,f+height*.52,amplitude],[fx,y-.63,.45],[fx,y-.218,1.64]],t)
            b.box('glass',d,x+side*(radius+.012),f+height*.5,.006,height-.44,radius*2-.065,0x8e9878)
            b.box('steel',d+side*(radius+.019),x,f+height*.5,radius*2-.03,height-.22,.038,ginza?0x364141:0xbfa47e)
            const front=d+side*(radius+.041)
            b.face(ginza?'jade-post':'ochre-post',front,x,(y+f)*.5,radius*2-.084,height-.49,side>0?PI:0)
            b.face('glass',front+side*.005,x,(y+f)*.5,radius*2-.084,height-.49,side>0?PI:0,0x8c8880)
            for(const h of [f+.24,y-.22])b.box('lamp',d+side*(radius+.04),x,h,radius*2-.048,.035,.012,t)
          }
        }else if(tochomae){
          pole(f+.09,.18,.008,'steel',0x717473)
          for(let dy=1.02;dy<height-.12;dy+=1.04)pole(f+dy,.014,.004,'paint',0x545a5d)
          pole(y-.19,.38,.041,'steel',0x525656)
        }else{
          pole(f+.17,.34,.023,'steel',0x505962)
          pole(y-.22,.44,.045,'paint',dark)
          pole(y-.5,.096,.012,'paint',trim)
          pole(y-.6,.043,.012,'steel',0xbcc2c5)
          if(theme===0||this.luxury){
            pole(f+.76,.026,.01,'paint',trim)
            pole(f+.82,.016,.01,'paint',dark)
          }
        }
        b.face('shadow',d,x,f+.026,2,1.7,0,0xffffff,-HALF)
        const signX=x+delta*(radius+.025)
        b.box('steel',d,signX,f+1.6,.042,1.52,.408,0x8d979b)
        b.face(this.labels.pole,d,signX+delta*.024,f+1.6,.372,1.485,delta*HALF)
        b.box('steel',d,signX,f+.712,.039,.118,.404,0x84898c)
        b.face(this.labels.operator,d,signX+delta*.021,f+.712,.382,.104,delta*HALF)
        if(i%4===3){
          b.box('red',d,x-delta*(radius+.04),f+1.14,.12,.48,.23,tint(0x881816,.4))
        }
      }
      if(nearStair)continue
      if(i%3===1&&i<count*2-1)this.bench(d+3.1,column+s*.22,s)
      if(i%5===0&&i<count*2-1)this.vending(d+2.06,island?center+s*.07:playerWall-s*.44,s)
      if(i%4===2&&i<count*2-1){
        const x=column+s*.24
        b.box('paint',d+3.1,x,f+1.49,.132,1.12,4.15,0x3b4248)
        b.face(this.labels.map,d+3.1,x-s*.075,f+1.49,4,1,-s*HALF)
        for(const o of [-1,1])b.box('steel',d+3.1+o*1.7,x,f+.52,.085,1.04,.085,0x636a70)
      }
    }
    this.stairs(stairs,island?center:playerWall-s*1.26)
  }
  private stairs(d:number,x:number){
    const {batch:b,floor:f,y}=this
    const count=Math.ceil((y-f)/.157)
    const width=this.island?2.14:1.64
    for(let j=0;j<count;j++){
      const h=(j+1)*.157
      b.box('base',d+j*.292,x,f+h/2,width,h,.294,0xaaa49c)
      b.box('steel',d+j*.292-.132,x,f+h,width,.014,.048,0xc0b9aa)
      if(j%6===0)b.box('paint',d+j*.292-.112,x,f+h+.007,width,.014,.036,0xd9ad48)
    }
    for(const o of [-1,1]){
      const xx=x+o*(width/2+.057)
      b.box('paint',d+count*.146,xx,(f+y)/2,.106,y-f,count*.305,0x8c8e8d)
      b.rod('steel',b.coord(d,xx-o*.11,f+.82),b.coord(d+count*.292,xx-o*.11,y+.82),.038,0xddd5c8)
      b.rod('strip',b.coord(d,xx-o*.059,f+.39),b.coord(d+count*.292,xx-o*.059,y+.39),.018,0xffe7ad)
    }
    b.box('rubber',d-.48,x,y-.7,width+.29,.56,.14,0x22252a)
    b.face(this.labels.exit,d-.556,x,y-.7,width+.19,.51,0)
  }
  private bench(d:number,x:number,s:number){
    const {batch:b,floor:f}=this
    for(let j=0;j<5;j++){
      const dz=d+(j-2)*.485
      b.box('paint',dz,x,f+.432,.446,.095,.45,this.seoulStyle?this.seoulStyle.seat:this.historic?0x975138:0x737f88)
      b.box('paint',dz,x+s*.232,f+.645,.077,.478,.45,this.seoulStyle?this.palette[1]:this.luxury?0x997d60:this.palette[2],0,0,-s*.11)
      b.box('steel',dz,x+s*.23,f+.812,.085,.028,.432,0x979690)
    }
    for(const o of [-1,1]){
      b.box('steel',d+o*.86,x,f+.236,.081,.43,.088,0x565d60)
      b.box('steel',d+o*1.22,x,f+.62,.43,.06,.042,0x6d7477)
    }
    b.box('steel',d,x,f+.362,.128,.07,2.35,0x525b5f)
    b.face('shadow',d,x,f+.03,1.58,4.4,0,0xffffff,-HALF)
  }
  private vending(d:number,x:number,s:number){
    const {batch:b,floor:f}=this
    const front=x-s*.384
    b.box('paint',d,x,f+.939,.73,1.86,1.15,0xf1efe9)
    b.box('rubber',d,x,f+.091,.736,.16,1.17,0x292f34)
    b.box('light',d,front,f+1.376,.038,.82,1.053,0xa9bdc9)
    b.box('strip',d,front,f+1.829,.059,.074,1.054,0x7a9aea)
    const rng=random(143)
    for(let j=0;j<3;j++){
      b.box('paint',d,front-s*.024,f+1+j*.235,.045,.06,1.05,0x3469ac)
      for(let i=0;i<10;i++){
        const dd=d+(i-4.5)*.098
        const col=[0x489c4d,0xbd3b20,0x426294,0xfbc467,0x865137,0xcfdaee][Math.floor(rng()*6)]
        b.pole('light',dd,front-s*.028,f+1.114+j*.235,.031,.151,col)
        b.box('light',dd,front-s*.053,f+1+j*.235,.02,.032,.055,0xedf7ee)
      }
    }
    b.box('glass',d,front-s*.065,f+1.39,.024,.78,1.064,0x869eb8)
    b.box('rubber',d,front,f+.33,.04,.234,.87,0x20242a)
    b.box('base',d+.29,front,f+.795,.065,.239,.28,0x485465)
    b.box('light',d+.29,front-s*.045,f+.811,.012,.065,.171,0x90d486)
  }
  private canopy(){
    const {batch:b,side:s,st,a,z,gap,wall,farWall,y,edge:e}=this
    const ceiling=this.palette[3]
    const widths=farWall-wall
    const open=this.elevated&&!this.shibuya
    const ginza=st.stop.code==='G09',kyobashi=st.stop.code==='G10',tochomae=st.stop.code==='E28'
    if(!this.shibuya){
      const minTrack=Math.min(0,gap),maxTrack=Math.max(0,gap)
      const roofMin=open?Math.max(wall,minTrack-4.6):wall-.24,roofMax=open?Math.min(farWall,maxTrack+4.6):farWall+.24
      b.sweep('cement',a,z,[[roofMin,y+.24,.48],[(roofMin+roofMax)/2,y+.24,1],[roofMax,y+.24,.48]],ceiling,2.3)
      const div=ginza?1.44:kyobashi?1.16:this.luxury?.207:this.metal?.38:.56
      for(let x=roofMin;x<roofMax;x+=div){
        b.sweep('base',a,z,[[x,y+.1,.6],[x,y+.043],[x+div*(ginza||kyobashi?.992:.88),y+.043],[x+div,y+.107,.5]],ginza?0x202026:this.luxury?0xa69f8e:ceiling,1,4.2)
      }
      for(let d=a;d<z;d+=2.8){
        b.box('steel',d,gap/2,y-.037,roofMax-roofMin,.137,.082,ginza?0x343336:this.metal?0x77838a:0x858478)
        if(ginza||kyobashi){
          for(const x of [e+.96,gap-e-.96]){
            b.box('paint',d,x,y-.205,2.12,.203,2.789,ginza?0xe5d8ba:0xf2e4d3)
            b.pole('rubber',d,x,y-.308,.182,.024,0x3d3d3e)
            b.pole('lamp',d,x,y-.328,.132,.029,0xffefd2)
            if(kyobashi){
              b.box('rubber',d+.92,x,y-.311,1.32,.05,.297,0x262521)
              for(let j=0;j<6;j++)b.box('steel',d+.81+.044*j,x,y-.339,1.32,.03,.013,0x938c7f)
            }
          }
        }
        if(open)b.box('steel',d,gap/2,y-.116,widths,.19,.18,0x665e54)
      }
    }else{
      const arch:ProfilePoint[]=[]
      for(let i=0;i<=32;i++){
        const t=i/32
        const x=wall+t*widths
        const h=4.67+Math.pow(Math.sin(PI*t),.54)*3.04+.79*Math.abs(Math.sin(t*2*PI))
        arch.push([x,h])
      }
      b.sweep('porcelain',a,z,arch,0xfdffff,3.6,3)
      for(let d=a;d<z;d+=2.8)for(let i=1;i<arch.length;i++){
        const [x0,y0]=arch[i-1],[x1,y1]=arch[i]
        b.rod('paint',b.coord(d,x0,y0-.14),b.coord(d,x1,y1-.14),.11,0xf4f6f6,.31)
      }
    }
    const lightY=this.shibuya?5.46:y-(ginza||kyobashi?.356:.26)
    const xs=this.stacked?[s*(e+.72),s*(e+2.87)]:[s*(e+.72),s*(e+2.87),gap-s*(e+.72),gap-s*(e+2.87)]
    if(this.island)xs.push(gap/2)
    if(ginza||kyobashi)xs.splice(0,xs.length,e+.115,gap-e-.115,...(kyobashi?[gap/2]:[]))
    for(const x of xs){
      b.sweep('steel',a,z,[[x-.145,lightY-.035],[x-.145,lightY+.091],[x+.145,lightY+.091],[x+.145,lightY-.035]],0x7b8081)
      for(let d=st.d-Math.floor((st.half-1.4)/2.8)*2.8;d<z-1.16;d+=2.8){
        const bulbCol=this.seoulStyle?this.seoulStyle.bulb:(ginza||kyobashi?0xffebcf:this.luxury?0xffedc8:0xdbeaff)
        b.box('lamp',d,x,lightY,.182,.072,ginza||tochomae?2.792:this.luxury?2.738:2.46,bulbCol)
        b.box('base',d+1.25,x,lightY-.013,.207,.085,.017,0x52565a)
      }
    }
    if(!ginza&&!kyobashi)for(const x of this.stacked?[-s*1.2]:[-s*1.2,gap+s*1.2]){
      for(let i=0;i<4;i++){
        const xx=x+i*.13
        b.sweep('steel',a,z,[[xx-.04,y-.24],[xx,y-.292],[xx+.046,y-.244],[xx+.04,y-.167],[xx-.04,y-.167]],i===0?0x91665c:0x77706a,1,3.3)
      }
      for(let d=a+2;d<z;d+=4.2){
        b.box('steel',d,x+.15,y-.318,.69,.065,.08,0x414447)
        b.box('strip',d,x-.28,y-.182,.089,.08,2.2,0xd9e9fb)
      }
    }
    // Suspended station boards and real connection colours.
    let j=0
    // Signs and their paired indicators hang between the 6.2 m pillar
    // centres. A cumulative phase error previously intersected end pillars.
    for(let d=st.d+1.97-Math.floor((st.half+.6)/12.4)*12.4;d<z-3.1;d+=12.4,j++){
      const x=s*(e+1.49)
      const h=Math.min(3.96,this.floor+2.57)
      const key=j%3===2?this.labels.exit:this.labels.platform
      const width=j%3===2?2.08:2.54
      b.box('rubber',d,x,h,width,.578,.14,0x343a3f)
      b.face(key,d-.074,x,h,width-.097,.494,0)
      b.face(key,d+.074,x,h,width-.097,.494,PI)
      for(const off of [-.76,.76]){
        b.box('steel',d,x+off,(y+h)/2,.035,y-h,.035,0x7f888b)
      }
      if(j%3===0){
        b.box('rubber',d+2.15,x,h,2.45,.657,.17,0x131719)
        b.face(this.labels.led,d+2.058,x,h,2.37,.593,0)
        b.face(this.labels.led,d+2.242,x,h,2.37,.593,PI)
        for(const off of [-.72,.72])b.box('steel',d+2.15,x+off,(y+h)/2,.038,y-h,.038,0x8c9194)
      }
      if(this.historic){
        b.pole('lamp',d+1.8,x+s*.69,3.91,.169,.52,0xff5621)
        for(const t of [-1,1])b.pole('base',d+1.8,x+s*.69,3.91+t*.28,.14,.067,0x302623)
      }
      if(this.luxury&&!ginza){
        for(let k=0;k<20;k++){
          const theta=k*PI/10,end=theta+PI/10
          const radius=.81,dd=d+4.4,xx=s*(e+1.79)
          b.rod('strip',b.coord(dd+radius*Math.cos(theta),xx+radius*Math.sin(theta),lightY-.3),
            b.coord(dd+radius*Math.cos(end),xx+radius*Math.sin(end),lightY-.3),.044,0xffe5bb)
        }
      }
    }
  }
  private ends(){
    const {batch:b,a,z,st,c,side,edge,gap,y,floor,island,playerWall}=this
    const x=side*(edge+.29)
    for(const d of [a,z]){
      gateOfTunnel(b,d)
      const dir=d===z?-1:1
      const endWidth=island?Math.abs(gap)-edge*2:Math.abs(playerWall)-edge
      const center=island?gap/2:(playerWall+side*edge)/2
      if(!this.elevated){
        b.box('cement',d,center,(y+floor)/2,endWidth,y-floor+.25,.28,0xa4a8a7)
        b.box('rubber',d+dir*.142,center,floor+1.04,1.22,2.15,.047,0x393e3d)
        b.box('paint',d+dir*.193,center,floor+1.04,1.093,2.06,.069,0x787e7e)
        b.box('glass',d+dir*.24,center,floor+1.51,.81,.54,.024,0x474a47)
        b.box('light',d+dir*.24,center,floor+2.34,.5,.23,.041,0x45bd8b)
        if(!island&&!this.stacked)b.box('cement',d,gap-center,(y+floor)/2,endWidth,y-floor,.22,0x878580)
      }else{
        b.box('steel',d,center,floor+.65,endWidth,1.22,.1,0x76777b)
      }
      for(const x of [side*(edge+.36),gap-side*(edge+.36)]){
        b.pole('base',d+dir*.5,x,floor+1.32,.054,2.62,0x777875)
        for(let j=0;j<5;j++)b.pole('paint',d+dir*.5,x,floor+.5+j*.34,.061,.16,0xffb535)
      }
    }
    const at=st.d+c.halfTrain+2.7
    b.box('steel',at,x,1.91,.044,1.75,.045,0x625f56)
    b.box('base',at,x,2.602,.44,.443,.08,0x262729)
    b.face(this.labels.stop,at-.044,x,2.602,.407,.407,0)
    for(const o of [-1,1]){
      const d=at-2.7+o*.15
      b.box('light',d,0,.01,.96,.008,.087,0xffbd36)
    }
    // 3D 플랫폼 전방 정위치 정차 LED 표시기 (500 ~ -500 cm)
    const indD=Math.min(z-.8,st.d+c.halfTrain+4.4)
    const indX=side*(edge+.40)
    const indY=2.68
    b.pole('steel',indD,indX,floor+(indY-floor-.22)*.5,.055,Math.max(.6,indY-floor-.22),0x6f7378)
    b.box('base',indD,indX,indY,.72,.44,.14,0x1b1e24)
    b.box('steel',indD-.09,indX,indY+.23,.75,.026,.14,0x2a2e36)
    const canvas=document.createElement('canvas')
    canvas.width=256;canvas.height=148
    const ctx=canvas.getContext('2d')!
    const tex=new T.CanvasTexture(canvas)
    tex.colorSpace=T.SRGBColorSpace
    const mat=new T.MeshBasicMaterial({map:tex,toneMapped:false})
    const mesh=new T.Mesh(new T.PlaneGeometry(.66,.38),mat)
    const p=c.frame(indD-.075)
    mesh.position.set(p.x-p.dz*indX,p.y+indY,p.z+p.dx*indX)
    mesh.rotation.set(0,p.yaw,0,'YXZ')
    this.group.add(mesh)
    this.stopCtx=ctx;this.stopTex=tex;this.stopMesh=mesh
    this.drawStopIndicator(Infinity)
  }
  private drawStopIndicator(remaining:number){
    const ctx=this.stopCtx,tex=this.stopTex
    if(!ctx||!tex)return
    const active=Number.isFinite(remaining)&&remaining<=12&&remaining>=-8
    const cm=active?Math.max(-500,Math.min(500,Math.round(remaining*100))):9999
    const state=!active?'idle':cm<-125?'over':cm<=125?'ok':remaining>5?'far':'near'
    const text=!active?'---':String(cm)
    const key=state+':'+text
    if(key===this.lastStopKey)return
    this.lastStopKey=key
    const w=256,h=148
    ctx.fillStyle='#0a0d11'
    ctx.fillRect(0,0,w,h)
    // Top LED status bar (matches real Korean subway stop indicator)
    const barColor=state==='ok'?'#1ee668':state==='over'?'#ff3030':state==='near'?'#ffae00':state==='far'?'#8a5a00':'#1e2329'
    const barGlow=state==='ok'?'#6bff9f':state==='over'?'#ff8080':state==='near'?'#ffe066':barColor
    ctx.save()
    ctx.fillStyle=barColor
    if(state!=='idle'){ctx.shadowColor=barColor;ctx.shadowBlur=16}
    ctx.beginPath()
    ctx.roundRect(14,12,w-28,50,6)
    ctx.fill()
    if(state!=='idle'&&state!=='far'){
      ctx.fillStyle=barGlow
      ctx.globalAlpha=0.45
      ctx.beginPath()
      ctx.roundRect(22,18,w-44,18,4)
      ctx.fill()
    }
    ctx.restore()
    // Bottom LED numeric readout (500 ~ -500 cm)
    ctx.fillStyle='#05070a'
    ctx.beginPath()
    ctx.roundRect(14,72,w-28,64,6)
    ctx.fill()
    const digitColor=state==='ok'?'#3cff82':state==='over'?'#ff4444':state==='near'?'#ffc42e':state==='far'?'#997324':'#2b313a'
    ctx.save()
    ctx.font='700 54px "Barlow Condensed","Inter Variable",monospace'
    ctx.textAlign='center'
    ctx.textBaseline='middle'
    ctx.fillStyle=digitColor
    if(state!=='idle'){ctx.shadowColor=digitColor;ctx.shadowBlur=12}
    ctx.fillText(text,w/2,106)
    ctx.restore()
    tex.needsUpdate=true
  }
  update(open:number,remaining=Infinity){
    this.drawStopIndicator(remaining)
    if(Math.abs(open-this.last)<.0001)return
    const distance=open*Math.max(.93,this.t.doorWidth*.5+.17)
    this.slideA.slide(-distance);this.slideB.slide(distance)
    this.steps.slide(Math.min(open*4,1)*.49)
    this.last=open
  }
  dispose(){
    this.jobs.length=0
    if(this.stopMesh){
      this.stopMesh.geometry.dispose()
      ;(this.stopMesh.material as T.Material).dispose()
      this.stopTex?.dispose()
      this.stopMesh=undefined;this.stopTex=undefined;this.stopCtx=undefined
    }
    this.group.removeFromParent();this.labels.dispose()
    this.batch.dispose();this.slideA.dispose();this.slideB.dispose();this.steps.dispose()
  }
}
