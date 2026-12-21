import * as T from 'three'
import {Batch,PI,random,tint,type ProfilePoint} from './geometry.ts'
import {canvasMap,latin,type Surfaces} from './materials.ts'
import {clamp,smoothstep} from '../lines.ts'
import {Course} from '../course.ts'
import {spans,onTruss} from './bridges.ts'

const offset=(x:number)=>()=>x
export function isRightHand(c:Course){
  return c.line.code==='L2'
}
export function oppositeSign(c:Course):1|-1{
  return isRightHand(c)?-1:1
}
export function isIsland(c:Course,s:{side:number}){
  return s.side===oppositeSign(c)
}
export function gapAt(c:Course,d:number){
  const s=c.nearest(d)
  const dir=oppositeSign(c)
  if(!isIsland(c,s))return dir*3.86
  const width=clamp(s.width||8,7.4,11.4)
  return dir*(3.86+(width-.92)*(1-smoothstep(s.half,s.half+85,Math.abs(d-s.d))))
}
export function isTube(c:Course,d:number){
  return ['E','Z','N','F','Y','I'].includes(c.line.code) || (c.line.code!=='G'&&Math.floor(c.before(d).d/1000)%4===2)
}
export function proportions(c:Course){
  const small=c.line.code==='E',older=c.line.code==='G'
  return {roof:small?4.45:older?4.78:5.48,side:small?2.38:2.66,tubeR:small?2.44:2.83,cy:small?1.87:2.2}
}
const interval=(a:number,b:number,step:number,fn:(d:number,i:number)=>void,off=0)=>{
  for(let i=Math.ceil((a-off)/step);i*step+off<b-1e-5;i++)fn(i*step+off,i)
}
function plate(kit:Surfaces,key:string,text:string,dark=false){
  if(!kit.has(key))kit.sign(key,canvasMap(256,128,(ctx,w,h)=>{
    ctx.fillStyle=dark?'#121c25':'#e0dfd3';ctx.fillRect(0,0,w,h)
    ctx.fillStyle=dark?'#fcab33':'#20242b';ctx.textAlign='center';ctx.textBaseline='middle'
    ctx.font='800 88px '+latin;ctx.fillText(text,w/2,h*.53,w*.94)
  }),dark?.87:.57)
  return key
}
function rails(b:Batch,a:number,z:number,second:boolean){
  const c=b.course,t=c.line.train
  const x0=second?(d:number)=>gapAt(c,d):offset(0)
  const g=(t.gauge+.067)/2
  const m=c.nearest((a+z)/2)
  const ground=!c.tunnel((a+z)*.5)
  const bridge=ground&&c.line.code==='T'&&onTruss(c,(a+z)/2)
  const stone=ground&&c.line.code!=='G'&&!bridge
  const width=1.82
  const pat=(d:number)=>ground?1:.54+.12*Math.cos(d*.83)**2
  if(bridge){
    // The open deck shows dark steel stringers and a narrow grated walk.
    for(const side of [-1,1]){
      const q=g*side
      b.sweep('paint',a,z,[[q-.17,-.57],[q-.17,-.29],[q+.17,-.29],[q+.17,-.57]],0x633e2e,1,2.4,x0)
      const guard=q-side*.216
      b.sweep('grime',a,z,[[guard-.055,-.149],[guard-.053,-.048],[guard+.045,-.048],[guard+.047,-.149]],0x995a35,.71,2.6,x0)
      b.sweep('steel',a,z,[[guard-.045,-.044],[guard+.037,-.044]],0x886045,1,2.6,x0)
    }
    b.sweep('grime',a,z,[[-.23,-.124],[.23,-.124]],0x9d8171,.91,2.3,x0)
    interval(a,z,1.25,d=>b.box('steel',d,x0(d),-.118,.466,.015,.023,0x4d413c))
  }else b.sweep(stone?'stone':'bed',a,z,[[-width,-.32,.2],[-1.34,-.274,.64],[-1,-.264],[-.5,-.29],[0,-.28],[1.1,-.275],[1.5,-.28,.55],[width,-.32,.2]],stone?0xada9a5:0x9d9b99,stone?1.35:2.4,2.5,x0,pat)
  if(!bridge)b.sweep('rubber',a,z,[[-1.77,-.42],[1.77,-.42]],0x252226,1,3,x0)
  for(const s of [-1,1]){
    const x=g*s
    b.sweep('grime',a,z,[[x-.07,-.15,.4],[x-.068,-.132],[x-.012,-.112],[x-.011,-.052],[x-.035,-.044],[x-.033,-.013],[x+.032,-.013],[x+.035,-.044],[x+.011,-.052],[x+.012,-.112],[x+.071,-.132],[x+.07,-.15,.4]],0xa88570,.65,2.2,x0)
    b.sweep('chrome',a,z,[[x-.034,-.02,.55],[x-.032,-.004],[x-.02,0],[x+.022,0],[x+.033,-.004],[x+.034,-.02,.52]],0xeceef2,1,2,x0)
    b.sweep('rubber',a,z,[[x-.135,-.194,.25],[x,-.195,.06],[x+.135,-.194,.25]],0x392c22,1,2,x0)
  }
  if(c.line.code==='E'){
    b.sweep('steel',a,z,[[-.18,-.095],[-.145,-.074],[.145,-.074],[.18,-.095]],0xa9a8a1,1,2,x0)
  }
  const rng=random(Math.round(a*112))
  interval(a,z,.625,d=>{
    const x=x0(d)
    b.box('sleeper',d,x,-.212,2.26,.124,.216,tint(bridge?0x553d32:ground?0x716862:0x544f4a,.53+rng()*.51))
    if(second)return
    for(const side of [-1,1]){
      b.box('steel',d,x+side*g,-.144,.266,.018,.151,0x50382b)
      for(const clip of [-1,1]){
        b.box('base',d,x+side*g+clip*.092,-.119,.05,.044,.075,0x594336,0,.14)
      }
    }
  })
  if(t.wire){
    const h=t.wire
    b.sweep('steel',a,z,[[-.022,h-.014,.64],[-.014,h+.022],[.014,h+.022],[.022,h-.014,.64]],0x4a4e52,1,2,x0)
    if(!ground){
      // Underground rigid overhead conductor rail (R-bar)
      b.sweep('steel',a,z,[[-.035,h+.045],[-.035,h+.13],[.035,h+.13],[.035,h+.045]],0x75756e,1,2,x0)
      interval(a,z,7.5,d=>{
        const x=x0(d),top=proportions(c).roof
        b.box('steel',d,x,h+.141,.23,.055,.126,0xa8acac)
        if(c.tunnel(d)||Math.abs(d-m.d)<=m.half){
          b.box('steel',d,x,(top+h)/2,.053,top-h-.2,.05,0x515357)
          b.pole('base',d,x,h+.26,.077,.16,0x968c6e)
          b.box('steel',d,x,top-.17,1.75,.087,.08,0x7b7d7c)
        }
      },.23)
    }else{
      // Surface/viaduct/bridge simple catenary: sagging messenger wire + 5m droppers
      const spanLen=30,mastOff=2
      const sagY=(d:number)=>{
        const u=(((d-mastOff)%spanLen)+spanLen)%spanLen/spanLen
        return h+1.12-2.4*u*(1-u)
      }
      const step=5
      for(let d0=a;d0<z-.01;d0+=step){
        const d1=Math.min(z,d0+step)
        b.rod('steel',b.coord(d0,x0(d0),sagY(d0)),b.coord(d1,x0(d1),sagY(d1)),.016,0x3c4146)
      }
      interval(a,z,5,d=>{
        const x=x0(d),topY=sagY(d),len=topY-h
        if(len>.08){
          b.box('steel',d,x,(h+topY)*.5,.018,len,.018,0x595f64)
          b.box('steel',d,x,h+.02,.042,.04,.042,0x8a8f94)
          b.box('steel',d,x,topY-.015,.038,.035,.038,0x7d8287)
        }
      },mastOff+2.5)
    }
  }else{
    const side=m.side>0?-1:1
    const x=1.15*side
    b.sweep('rubber',a,z,[[x-.085,.064],[x-.087,.177],[x+.085,.177],[x+.085,.064]],0x77654e,1,2,x0)
    b.sweep('steel',a,z,[[x-.055,.085],[x-.055,.117],[x+.055,.117],[x+.055,.085]],0x847661,1,2,x0)
    interval(a,z,2.5,d=>{
      b.box('base',d,x0(d)+x,.006,.115,.29,.09,0x4c3c36)
      b.box('base',d,x0(d)+x,.195,.18,.02,.063,0x423c34)
    })
  }
}
function tunnel(b:Batch,a:number,z:number,tube:boolean){
  const c=b.course,dim=proportions(c),r=dim.tubeR,cy=dim.cy
  const h=dim.roof,wall=tube?r:dim.side
  const dir=oppositeSign(c)
  const other=(d:number)=>gapAt(c,d)
  const leftShift=dir<0?other:offset(0)
  const rightShift=dir>0?other:offset(0)
  const pow=(d:number,_x:number,y:number)=>{
    return (.26+.74*Math.pow(.5+.5*Math.cos((d-1.25)*PI/7.5),3))*(.48+.4*Math.min(1,y/1.2))*(.89+.11*Math.sin(d*.24))
  }
  // Close the structure under both tracks, including the centre service path
  // where tracks diverge to wrap around island platforms.
  const floorL=dir>0?-wall-.4:(tube?-wall-.2:-wall-17)
  const floorR=dir>0?(tube?wall+.2:wall+17):wall+.4
  b.sweep('bed',a,z,[[floorL,-.39],[floorR,-.39]],0x474444,2.6)
  if(tube){
    const profile:ProfilePoint[]=[]
    for(let i=0;i<=28;i++){
      const t=-.34*PI+i/28*PI*1.68
      profile.push([r*Math.cos(t),cy+r*Math.sin(t)])
    }
    b.sweep('liner',a,z,profile,0xadafb5,2.4,1.6,undefined,pow)
    interval(a,z,1.25,(d,j)=>{
      let prev=b.coord(d,r*Math.cos(-.33*PI),cy+r*Math.sin(-.33*PI))
      for(let i=1;i<=16;i++){
        const theta=(-.33+i/16*1.66)*PI
        const next=b.coord(d,r*Math.cos(theta),cy+r*Math.sin(theta))
        b.rod('rubber',prev,next,j%6===0?.04:.017,0x302d2a)
        if(i%2===0&&j%3===0)b.box('steel',d,(r-.04)*Math.cos(theta),cy+(r-.04)*Math.sin(theta),.095,.08,.16,0x625b52)
        prev=next
      }
    })
  }else{
    b.sweep('cement',a,z,[[-wall,-.3,.36],[-wall,.1],[-wall,h-.59],[-wall+.32,h-.25]],0x948884,2.55,1.5,leftShift,pow)
    b.sweep('cement',a,z,[[wall-.32,h-.25],[wall,h-.59],[wall,.1],[wall,-.3,.36]],0x928a85,2.55,1.5,rightShift,pow)
    b.sweep('liner',a,z,[[-wall+.25,h-.22,.57],[1.94,h],[wall+15,h+.55,.56]],0x868178,2.55,2.25,leftShift,pow)
    b.sweep('liner',a,z,[[-2.3,h-.015,.57],[wall-.24,h-.21,.57]],0x766e62,2.55,2.25,rightShift,pow)
    b.sweep('bed',a,z,dir>0?[[.75,-.355],[wall+1,-.355]]:[[-wall-1,-.355],[-.75,-.355]],0x575450,3.4)
    interval(a,z,4.4,(d,i)=>{
      const x=other(d)/2
      if(Math.abs(x)>1.83){
        b.box('column',d,x,h/2-.27,.28,h+.22,.26,0x494746)
        b.box('base',d,x,h-.39,.56,.26,.42,0x5a5149)
        if(i%4===1)b.box('paint',d,x,.81,.306,.116,.274,0xbaa266)
        if(i%11===2){
          // 서울 지하철 터널 비상구/대피 유도등 (녹색 발광)
          b.box('rubber',d,x,1.62,.31,.24,.36,0x17241e)
          b.box('light',d,x,1.62,.325,.16,.28,new T.Color(.18,1.95,.72))
        }
        b.box('base',d,x,h-.24,Math.abs(other(d))+wall*2,.23,.24,0x443e38)
      }
    })
  }
  const intervalX=(s:number,d:number)=>s*(wall-(tube?.36:.04))+(s===dir&&!tube?other(d):0)
  for(const side of [-1,1]){
    const shift=(d:number)=>intervalX(side,d)
    const w=.41*side
    b.sweep('cement',a,z,[[-w,-.29,.45],[-w,.06],[w*.95,.06,.2]],0x77736d,1.8,2.6,shift,pow)
    for(let i=0;i<8;i++){
      const y=.43+i*.124+(i>4?.44:0)
      const x=-side*(.15+(i%2)*.035)
      const rr=i===5?.062:.041
      b.sweep(i>4?'steel':'rubber',a,z,[[x-rr,y],[x-rr*.65,y+rr],[x+rr*.63,y+rr],[x+rr,y],[x+rr*.55,y-rr],[x-rr*.64,y-rr],[x-rr,y]],i===7?0x633326:i>4?0x595354:0x26272c,1,3.25,shift)
    }
    interval(a,z,2.5,(d,i)=>{
      const x=shift(d)
      b.box('steel',d,x-side*.055,1.14,.085,1.72,.058,0x5c564c)
      for(const y of [.35,1.41,1.96])b.box('steel',d,x-side*.13,y,.34,.05,.061,0x6d635a)
      if(i%8===4){
        b.box('paint',d,x-side*.201,1.05,.22,.55,.46,0x7a2921)
        b.box('dim',d,x-side*.32,1.22,.03,.06,.31,0xd3c7ad)
      }
    })
  }
  interval(a,z,7.5,(d,i)=>{
    const s=i%2===0?-1:1
    const y=tube?cy+.67:2.85
    const x=intervalX(s,d)-s*.135
    b.box('steel',d,x,y,.143,.21,1.64,0x54544f)
    b.box('lamp',d,x-s*.09,y,.058,.084,1.45,i%9===0?0xffc85c:0xc4e4fe)
    b.box('base',d,x-s*.09,y,.07,.12,.022,0x6d7275)
    if(i%2===0)b.box('dim',d,-dir*1.73,.09,.085,.1,.14,0xffdab1)
  },1.25)
  interval(a,z,50,(d)=>{
    const x=intervalX(-dir,d)+dir*.34
    const km=Math.floor(c.chainage(d)/100)
    const key=plate(b.kit,'km'+km,(km/10).toFixed(1))
    b.ownSign(key)
    b.box('paint',d,x,1.83,.38,.22,.045,0x433f39)
    b.face(key,d-.026,x,1.83,.35,.185,0)
  })
  interval(a,z,137.5,d=>{
    const x=dir*1.8
    b.box('rubber',d,x,1.56,.21,.63,.125,0x151719)
    b.box('steel',d,x,.68,.055,1.6,.051,0x635e5d)
    b.box('light',d-.077,x,1.72,.086,.086,.036,new T.Color(.025,2.52,1.16))
    b.box('base',d-.077,x,1.49,.084,.084,.036,0x422d28)
  },42)
}
function viaduct(b:Batch,a:number,z:number){
  const c=b.course
  if(c.line.code==='T'&&onTruss(c,(a+z)/2)){
    const width=gapAt(c,(a+z)/2)
    for(const [x,s] of [[-2.42,-1],[width+2.42,1]]){
      b.sweep('steel',a,z,[[x-.52,-.24],[x-.52,-.14],[x+.52,-.14],[x+.52,-.24]],0x8c8984,1)
      b.sweep('paint',a,z,[[x-.43,-.84],[x-.43,-.44],[x+.43,-.44],[x+.43,-.84]],0x828c90,1)
      for(const y of [.32,.7,.99]){
        b.sweep('steel',a,z,[[x+s*.12,y-.014],[x+s*.12,y+.014],[x+s*.164,y+.014],[x+s*.164,y-.014]],0x83888a,.72)
      }
      interval(a,z,2.5,d=>b.box('steel',d,x+s*.131,.431,.051,1.167,.06,0x979fa2))
      interval(a,z,.89,d=>b.box('rubber',d,x,-.13,1.04,.018,.015,0x474342))
    }
    b.sweep('grime',a,z,[[1.47,-.22],[1.47,-.12],[width-1.47,-.12],[width-1.47,-.22]],0x938777,1.18)
    interval(a,z,2.575,d=>b.box('paint',d,width*.5,-.613,width+5.84,.569,.244,0x778489))
    return
  }
  // From an open portal the rails climb through a concrete cutting before
  // reaching viaduct level. Follow the modelled ground AND build a full
  // U-shaped concrete approach cutting within 220m of every tunnel portal.
  const dir=oppositeSign(c)
  const leftShift=dir<0?(d:number)=>gapAt(c,d):offset(0)
  const rightShift=dir>0?(d:number)=>gapAt(c,d):offset(0)
  const portalPts:number[]=[]
  for(let i=1;i<c.track.zones.length;i++){
    if(c.track.zones[i][1]!==c.track.zones[i-1][1])portalPts.push(c.track.zones[i][0])
  }
  const roofH=proportions(c).roof
  const banks=Math.max(1,Math.ceil((z-a)/4))
  for(let n=0;n<banks;n++){
    const start=a+n*(z-a)/banks,end=a+(n+1)*(z-a)/banks
    const d=(start+end)*.5,span=end-start+.09,p=c.frame(d)
    const upper=c.surfaceLevel(d)-p.y
    const river=c.track.water?.some(([q,r])=>d>q-10&&d<r+10)
    let minPortal=Infinity
    for(const pt of portalPts){
      const dist=Math.abs(d-pt)
      if(dist<minPortal)minPortal=dist
    }
    const ramp=!river&&minPortal<220?1-smoothstep(12,215,minPortal):0
    const wallTop=ramp>0.01?Math.max(upper,1.05+(roofH+0.55-1.05)*ramp):upper
    for(const s of [-1,1]){
      const x=s<0?leftShift(d)-2.83:rightShift(d)+2.83
      if(wallTop>-.8){
        const wallH=wallTop+1.6
        b.box('cement',d,x,(wallTop-.8)*.5,.44,wallH,span,0x9b968e)
        b.box('column',d,x,wallTop+.42,.56,.72,span,0x7d7c79)
        b.box('steel',d,x,wallTop+.84,.48,.09,span,0x555a5e)
        // Formwork vertical expansion joints every ~8m
        if(n%2===0)b.box('column',start,x-s*.23,(wallTop+.4)*.5,.06,wallH*.95,.07,0x67635c)
        // Lower trackside cable tray along concrete cutting wall
        if(ramp>0.12){
          b.box('rubber',d,x-s*.26,.65,.12,.18,span,0x2e3136)
          b.box('steel',d,x-s*.24,1.05,.09,.07,span,0x5e6368)
        }
        // Upper safety glass/parapet along U-cutting crest
        b.box('glass',d,x,wallTop+1.52,.08,1.28,span-.16,0xa8c8d8)
        b.box('steel',d,x,wallTop+2.18,.14,.08,span,0x5b646b)
        b.box('steel',start,x,wallTop+1.52,.14,1.36,.14,0x586066)
        // Linear wall-mounted approach lights inside the concrete cutting
        if(n%4===1&&wallTop>1.8){
          const ly=Math.min(wallTop-.55,2.45)
          b.box('steel',d,x-s*.28,ly,.16,.22,1.24,0x363b40)
          b.box('lamp',d,x-s*.36,ly,.07,.12,1.12,0xeaf4ff)
        }
      }
      // Seamless concrete shoulder slab at top of cutting to bridge ground cutout
      if(!river&&(wallTop>-2.2||ramp>0.05)){
        const deckW=ramp>0.05?14.0:4.2
        b.box('base',d,x+s*(deckW*.5+0.22),wallTop+.12,deckW,.22,span+.24,0x777976)
      }
    }
    // Wayside green approach signal ~40m ahead of tunnel portal
    if(ramp>0.55&&Math.abs(minPortal-40)<2.2){
      const sx=rightShift(d)+2.05
      b.box('steel',d,sx,1.2,.08,2.4,.08,0x5c6368)
      b.box('rubber',d,sx,2.25,.30,.82,.22,0x1a1e22)
      b.box('light',d-.12,sx,2.44,.14,.14,.04,new T.Color(.12,2.4,1.15))
      b.box('base',d-.12,sx,2.14,.14,.14,.04,0x382825)
      b.box('paint',d-.08,sx,1.62,.24,.24,.04,0xe8e8e2)
    }
  }
  b.sweep('cement',a,z,[[-2.72,-1.33],[-2.72,-.35],[-2.6,-.35],[2.52,-.35],[2.52,-1.33]],0xacaaa2,2,3.2,leftShift)
  b.sweep('cement',a,z,[[-2.52,-1.33],[-2.52,-.35],[2.72,-.35],[2.72,-1.33]],0xacaaa2,2,3.2,rightShift)
  for(const side of [-1,1]){
    const edge=side*2.48
    const x0=side===-1?leftShift:rightShift
    b.sweep('cement',a,z,[[edge,-.4,.7],[edge,.83],[edge+side*.23,.83],[edge+side*.23,-.4]],0xdadbd7,2,2.5,x0)
    for(const y of [1.02,1.23])b.sweep('steel',a,z,[[edge,y-.03],[edge,y+.03],[edge+.04,y+.03]],0xbec6c6,1,2,x0)
    interval(a,z,2.4,d=>b.box('steel',d,x0(d)+edge,1.02,.05,.5,.05,0x6b7073))
  }
  // Side feeder wires along outer catenary masts
  if(c.line.train.wire){
    for(const [xFn,out] of [[leftShift,-2.52],[rightShift,2.52]] as const){
      b.sweep('rubber',a,z,[[out-.016,6.18],[out+.016,6.18],[out+.016,6.21],[out-.016,6.21]],0x262a2e,1,3,xFn)
    }
  }
  interval(a,z,30,d=>{
    if(c.line.code==='T'&&c.track.water?.some(([u,v])=>v-u>400&&Math.abs((u+v)*.5-d)<529))return
    const h=6.75,wireH=c.line.train.wire||4.75
    const g=gapAt(c,d)
    const lx=leftShift(d)-2.29,rx=rightShift(d)+2.29
    // Korean railway lattice steel catenary masts (트러스 철주)
    for(const [mx,s] of [[lx,-1],[rx,1]]){
      b.box('base',d,mx,.42,.38,.86,.38,0x999a91)
      for(const dx of [-.11,.11])for(const dz of [-.11,.11]){
        b.box('steel',d+dz,mx+dx,h*.5,.042,h,.042,0x7c8388)
      }
      for(let y=.95;y<h-.35;y+=.72){
        b.rod('steel',b.coord(d-.11,mx-.11,y),b.coord(d+.11,mx+.11,y+.72),.016,0x8b9296)
        b.rod('steel',b.coord(d+.11,mx-.11,y),b.coord(d-.11,mx+.11,y+.72),.016,0x8b9296)
        b.box('steel',d,mx,y,.26,.032,.26,0x767d82)
      }
      // Feeder wire standoff bracket & ceramic insulator
      b.box('steel',d,mx+s*.18,6.12,.36,.05,.05,0x6d7479)
      b.pole('paint',d,mx+s*.23,6.17,.048,.12,0xd8d5cc)
    }
    // Overhead truss portal beam across both tracks
    const midX=(lx+rx)*.5,spanW=rx-lx+.5
    b.box('steel',d,midX,h-.12,spanW,.08,.18,0x7a8286)
    b.box('steel',d,midX,h-.54,spanW,.08,.18,0x747c80)
    const bays=Math.max(4,Math.round(spanW/1.1))
    for(let k=0;k<bays;k++){
      const x0=lx+k*(rx-lx)/bays,x1=lx+(k+1)*(rx-lx)/bays
      b.rod('steel',b.coord(d,x0,h-.54),b.coord(d,x1,h-.12),.022,0x838b90)
      b.rod('steel',b.coord(d,x0,h-.12),b.coord(d,x1,h-.54),.022,0x838b90)
    }
    // Dropper stanchions, ceramic suspension insulators, and steady arms (곡선당김금구) per track
    for(const tx of [0,g]){
      const mesY=wireH+1.12
      b.box('steel',d,tx,(h-.54+mesY)*.5,.046,Math.max(.1,h-.54-mesY),.046,0x555b60)
      b.pole('paint',d,tx,mesY+.18,.075,.32,0xe2dfd6)
      b.box('steel',d,tx,mesY,.12,.06,.12,0x787e82)
      // Side registration post + diagonal steady arm gripping the contact wire
      const regX=tx+(tx===0?1:-1)*.85
      b.box('steel',d,regX,(h-.54+wireH+.15)*.5,.048,h-.54-wireH-.15,.048,0x646b70)
      b.rod('steel',b.coord(d,regX,wireH+.28),b.coord(d,tx,wireH+.03),.019,0x888f94)
      b.pole('paint',d,regX-(tx===0?.14:-.14),wireH+.24,.045,.16,0xdcd9d0)
    }
  },2)
}
function portal(b:Batch,d:number,narrow:boolean){
  const c=b.course,{roof,side,tubeR,cy}=proportions(c)
  const other=gapAt(c,d)
  const span=Math.abs(other)
  const h=narrow?tubeR+cy-.16:roof-.19
  const wall=narrow?tubeR-.1:side
  for(const x of [Math.min(0,other)-wall-.45,Math.max(0,other)+wall+.45]){
    b.box('cement',d,x,h/2,.96,h+1,.55,0x88827d)
    b.box('rubber',d,x,h*.5,1.04,h-1.3,.57,0x333847)
  }
  if(narrow)b.box('liner',d,other,h/2,Math.max(.1,span),h+1,.45,0x7a736e)
  b.box('cement',d,other/2,h+.85,span+2*wall+4.5,1.78,.7,0x7a7c78)
  b.box('steel',d,other/2,h-.11,span+2*wall,.15,.18,0x403732)
  // 포털 상단 환기 루버 & 안전 유도등
  b.box('paint',d,other/2,h+.88,span+wall*1.2,.68,.78,0x27362e)
  b.box('light',d-.42,other/2,h+.32,1.6,.12,.06,new T.Color(1.4,1.65,1.35))
  for(const side of [-1,1]){
    const x=side<0?-1.82:1.81
    b.box('dim',d-.4,x,.54,.13,.22,.04,0xffbd42)
  }
}
export function trackSection(c:Course,kit:Surfaces,a:number,z:number){
  const b=new Batch(c,kit,'Track '+Math.round(a))
  const split:number[]=[a,z]
  const transitions:number[]=[]
  if(c.line.code==='T')for(const span of spans(c))if(span.truss)for(const d of [span.a,span.b])if(d>a&&d<z)split.push(d)
  for(const st of c.stations){
    if(st.d-st.half>=z||st.d+st.half<=a)continue
    for(const d of [st.d-st.half,st.d+st.half])if(d>a&&d<z)split.push(d)
  }
  for(let i=1;i<c.track.zones.length;i++){
    const d=c.track.zones[i][0]
    if(d>a&&d<z&&c.track.zones[i-1][1]!==c.track.zones[i][1]){
      split.push(d);transitions.push(d)
    }
  }
  split.sort((x,y)=>x-y)
  for(let j=0;j<split.length-1;j++){
    const start=split[j],end=split[j+1],mid=(start+end)/2
    if(end-start<.02)continue
    const st=c.nearest(mid),inPlatform=Math.abs(st.d-mid)<st.half
    const underground=c.tunnel(mid)
    const tube=isTube(c,mid)
    rails(b,start,end,false)
    if((!underground||!tube||inPlatform)&&!(inPlatform&&st.layout==='stacked'))rails(b,start,end,true)
    if(!inPlatform){
      if(underground)tunnel(b,start,end,tube)
      else viaduct(b,start,end)
    }
  }
  for(const d of transitions)portal(b,d,isTube(c,d))
  return b.finish()
}
export function gateOfTunnel(b:Batch,d:number){
  if(b.course.tunnel(d))portal(b,d,isTube(b.course,d))
}
