import type { TrainSpec } from './fleet'
import {
  CoachMesh, alloy, chrome, desk, doorLamp, enamel, gel, glassNote, glyph, ink, lining, mix, monitor, paint, rail, rearLamp,
  rubber, sideAt, sides, sticker, tint, trim, window, type Finish, type Surface, type V
} from './geometry'
import {placard,screen} from './printing'

export interface CarSpace {
  front:number
  back:number
  cabBack:number
  eave:number
  ceiling:number
  doorHeight:number
  half:number
}
export function carSpace(f:TrainSpec,cab:boolean):CarSpace{
  const front=-f.length/2+(cab?.48:.24)
  const back=f.length/2-.24
  const cabBack=cab?Math.min(f.doors[0]-f.doorWidth/2-.135,-f.length/2+2.21):front+.05
  const eave=f.height-(f.code==='E'?.218:.251)
  const ceiling=Math.min(f.height-.097,f.floor+2.265)
  const doorHeight=f.code==='E'?1.85:f.code==='G'?1.84:1.87
  return {front,back,cabBack,eave,ceiling,doorHeight,half:f.width/2}
}
export const painted=(f:TrainSpec)=>'GMA'.includes(f.code)?paint:alloy
const gasket=0x182027
const cream=0xe6e5df
function bandProfile(f:TrainSpec):[number,number,number][]{
  const a=f.band,b=f.accent
  switch(f.code){
    case 'G': return [[.473,.537,a],[.529,.568,b],[.565,.581,0x5c2221]]
    case 'M': return []
    case 'H': return [[.56,.65,0xf0f5f6],[.65,.70,b],[.70,.746,a]]
    case 'T': return [[.37,.474,b],[.474,.605,a],[.605,.628,0xe6f0f1]]
    case 'C': return [[.385,.523,a],[.523,.595,b],[.595,.632,a]]
    case 'Y':case 'F': return [[.406,.479,b],[.479,.612,a]]
    case 'Z': return [[.38,.521,b],[.521,.622,a]]
    case 'L2': return [[.37,.44,b],[.44,.60,a],[.60,.62,b]]
    case 'S': return [[.29,.385,b],[.385,.654,a],[.654,.714,b]]
    case 'N': return [[.286,.371,a],[.371,.407,0xffffff],[.407,.434,0x737578],[.434,.473,0xefefeb],[.473,.561,b]]
    default:return []
  }
}
function stripe(m:CoachMesh,f:TrainSpec,x:number,z0:number,z1:number){
  const {floor,code}=f
  const S=sideAt(x+Math.sign(x)*.003)
  for(const [lo,hi,c] of bandProfile(f)){
    if(code==='N') {
      const wave=(z:number)=>-.095*Math.cos(Math.PI*4*z/f.length)
      const count=Math.max(1,Math.ceil((z1-z0)/.28))
      for(let j=0;j<count;j++){
        const a=mix(z0,z1,j/count),b=mix(z0,z1,(j+1)/count)
        m.quad(paint,c,S(a,floor+lo+wave(a)),S(b,floor+lo+wave(b)),S(b,floor+hi+wave(b)),S(a,floor+hi+wave(a)))
      }
    }else m.sheet(paint,c,S,z0,floor+lo,z1,floor+hi)
  }
}
function roofBands(m:CoachMesh,f:TrainSpec,x:number,z0:number,z1:number,eave:number,cabBack?:number){
  const {code,band,accent}=f
  const S=sideAt(x+Math.sign(x)*.003)
  const b=(lo:number,hi:number,color:number)=>m.sheet(paint,color,S,z0,eave-lo,z1,eave-hi)
  if(code==='M'){
    b(.199,.027,0xe9e7e1)
    for(const sign of sides){
      for(let j=0;j<150;j++) {
        const a=mix(z0,z1,j/150),v=mix(z0,z1,(j+1)/150)
        const y=(z:number)=>eave-.113+sign*.034*Math.sin(z*7.7)
        m.quad(paint,0x6b2335,[(x+Math.sign(x)*.006),y(a)-.006,a],[(x+Math.sign(x)*.006),y(v)-.006,v],[(x+Math.sign(x)*.006),y(v)+.006,v],[(x+Math.sign(x)*.006),y(a)+.006,a])
      }
    }
    if(cabBack!==undefined)m.fill(paint,0xe9e7e1,S,[[cabBack-.067,eave-.066],[cabBack+.03,eave-.072],[cabBack+.13,f.floor-.11],[cabBack+.026,f.floor-.11]])
  }else if(code==='T'){
    b(.137,.028,band);b(.164,.137,0xf2f0eb);b(.188,.164,accent)
  }else if(code==='N'){
    b(.08,.02,band);b(.124,.08,0xf5f1f0);b(.164,.124,accent)
  }else if(code==='A'){
    b(.12,0,band)
  }else if('CHFZY'.includes(code)){
    b(.087,.008,band);b(.124,.087,accent)
  }
}
interface Bay {
  z0:number;z1:number;bottom:number;top:number
  wy:number;ww:number;wh:number;radius:number
  skin:Finish;color:number;inside:number;outer:number;inner:number
}
/** Wall bay with an actual window cutout, beveled gasket and an inward reveal. */
function panel(m:CoachMesh,p:Bay) {
  const {z0,z1,bottom,top,wy,ww,wh,radius,outer,inner}=p
  const center=(z0+z1)/2,dir=Math.sign(outer)
  const a=center-ww/2,b=center+ww/2,l=wy-wh/2,h=wy+wh/2
  const outside=sideAt(outer),inside=sideAt(inner)
  const skin=(f:Finish,c:number,S:Surface)=>{
    if(ww<=.15){m.sheet(f,c,S,z0,bottom,z1,top);return}
    m.sheet(f,c,S,z0,bottom,z1,l)
    m.sheet(f,c,S,z0,h,z1,top)
    m.sheet(f,c,S,z0,l,a,h)
    m.sheet(f,c,S,b,l,z1,h)
  }
  skin(p.skin,p.color,outside)
  skin(lining,p.inside,inside)
  if(ww<=.15)return
  if(m.distant){
    m.ring(rubber,gasket,outside,center,wy,ww,wh,.002,.029,inside,.028,1)
    m.round(window,0x263747,inside,center,wy,ww-.057,wh-.057,.029,1)
    if(ww>1.43)m.box(trim,0x495258,[outer,wy,center],[.016,wh-.028,.034])
    return
  }
  const lip=sideAt(outer+dir*.004)
  const glass=sideAt(outer-dir*.014)
  const seal=sideAt(inner+dir*.012)
  const k=m.detailed?7:2
  m.ring(p.skin,p.color,outside,center,wy,ww,wh,.001,.007,lip,radius,k)
  m.ring(chrome,0xd7dadb,lip,center,wy,ww-.014,wh-.014,radius,.011,lip,radius-.011,k)
  m.ring(rubber,gasket,lip,center,wy,ww-.036,wh-.036,radius-.011,.018,glass,radius-.029,k)
  m.ring(lining,p.inside,inside,center,wy,ww,wh,.001,.009,inside,radius,k)
  m.ring(rail,0xbac3c5,inside,center,wy,ww-.018,wh-.018,radius,.006,seal,radius-.004,k)
  m.ring(rail,0xabb2b5,seal,center,wy,ww-.030,wh-.030,radius-.004,.014,glass,radius-.018,k)
  m.ring(rubber,0x1e2224,glass,center,wy,ww-.058,wh-.058,radius-.018,.007,glass,radius-.029,k)
  m.round(window,0x243e49,glass,center,wy,ww-.0715,wh-.0715,radius-.029,k)
  if(ww>1.43){
    const a=(outer+inner)*.5
    m.box(trim,0x5f6768,[a,wy,center],[Math.abs(outer-inner)+.004,wh-.032,.042])
    m.box(chrome,0xe2e6e4,[inner,wy-.007,center],[.012,wh-.065,.026])
    m.box(rubber,0x263635,[inner-dir*.012,wy+.155,center],[.019,.09,.046])
  }
}
function carDoor(m:CoachMesh,f:TrainSpec,g:CarSpace,side:number,z:number,index:number,reverse:boolean){
  const {half,doorHeight:dh,eave}=g
  const D=f.doorWidth,o=side*half,i=side*(half-.115),b=f.floor,top=b+dh
  const S=sideAt(o)
  const doorColor=f.code==='A'?f.band:f.body
  const liningColor='GHM'.includes(f.code)?0xe8e4dd:0xe1e1dc
  m.sheet(painted(f),f.body,S,z-D/2,top,z+D/2,eave)
  m.sheet(lining,cream,sideAt(i),z-D/2,top,z+D/2,eave)
  m.sheet(painted(f),f.body,S,z-D/2,b-.225,z+D/2,b)
  m.box(trim,0x687376,[side*(half-.057),top+.006,z],[.119,.02,D+.061])
  m.box(chrome,0x9ea8a7,[side*(half-.063),b+.002,z],[.149,.018,D+.05])
  for(const d of sides){
    const jamb=z+d*D/2
    // A narrow air gap between the two skins receives the sliding door.
    m.box(rubber,gasket,[o-side*.006,b+dh/2,jamb],[.015,dh,.03])
    m.box(trim,0xb6b9b7,[i+side*.015,b+dh/2,jamb],[.035,dh,.047])
    if(m.detailed){
      const x=i-side*.016,zc=jamb+d*.097
      m.tube(rail,0xd9dddb,[[x+side*.02,b+.36,zc],[x-side*.042,b+.42,zc],[x-side*.042,b+1.53,zc],[x+side*.02,b+1.59,zc]],.011,8)
      m.sticker(sticker,placard.caution,sideAt(i-side*.009),jamb+d*.029,b+1.21,side*.034,.34)
    }
    const w=D/2-.008
    const a=z+d*.005,h=z+d*(D/2-.003)
    const center=z+d*D/4
    const lo=Math.min(a,h),hi=Math.max(a,h)
    m.slide=(reverse?-side:side)<0?[d*w,0]:[0,d*w]
    const outer=o-side*.029,inner=i+side*.042
    const frameTop=b+dh-.004
    const ww=Math.min(.565,w-.142),wy=b+1.25,wh=f.code==='M'?1.071:.946
    panel(m,{z0:lo,z1:hi,bottom:b+.013,top:frameTop,wy,ww,wh,radius:.086,outer,inner,skin:painted(f),color:doorColor,inside:liningColor})
    m.box(rubber,0x161d1b,[side*(half-.055),b+dh/2,a],[.047,dh-.007,.012])
    m.box(trim,0xb2b9bf,[side*(half-.055),b+dh/2,h],[.044,dh-.007,.012])
    m.box(enamel,0xf6b700,[inner-side*.002,b+dh/2,a+d*.012],[.006,dh-.016,.015])
    m.box(rail,0xa4a9aa,[inner-side*.002,b+.04,center],[.005,.056,w-.013])
    if(m.detailed) {
      // Both print faces sit on the window itself, not on the inner/outer
      // door skins. The hidden print face is culled in the label shader.
      const glass=outer-side*.014
      m.sticker(glassNote,placard.doornote,sideAt(glass-side*.0007),center,wy+.125,side*.118,.151)
      m.sticker(glassNote,placard.doornote,sideAt(glass+side*.0007),center,wy+.125,-side*.118,.151)
    }
    if(!'IAE'.includes(f.code))stripe(m,f,outer,lo+.003,hi-.003)
    m.slide=[0,0]
  }
  const ledY=b+dh+.116
  const boardW=Math.min(D-.07,1.14)
  m.box(enamel,0x1c2225,[i-side*.024,ledY,z],[.049,.214,boardW+.029])
  if(!m.distant)m.sticker(monitor,screen.travel,sideAt(i-side*.05),z,ledY,side*boardW,.186)
  m.box(reverse?rearLamp:doorLamp,0xff7724,[i-side*.056,top+.006,z],[.012,.012,.28])
  if(m.detailed) {
    const metal=sideAt(i-side*.014)
    const exterior=sideAt(o+side*.017)
    const yellow=0xe2b62d
    // Rubber door seals, brushed guide channels and two staggered sill steps.
    m.box(rubber,0x1c2426,[i-side*.008,top-.012,z],[.016,.017,D+.046])
    m.box(rail,0xc5cdce,[i-side*.017,top-.032,z],[.012,.014,D+.064])
    m.box(rail,0xa1a6a3,[o+side*.008,b-.012,z],[.091,.025,D+.046])
    m.box(rubber,0x191d21,[o+side*.023,b-.072,z],[.036,.081,D+.057])
    m.box(alloy,0xbcc0c2,[o+side*.042,b-.109,z],[.044,.022,D+.103])
    for(let j=0;j<6;j++)m.box(rail,j%2?0x4b5152:0xb3b7bc,
      [o-side*(.007+j*.019),b+.012,z],[.007,.004,D-.012])
    for(const k of sides) {
      const edge=z+k*D/2
      m.box(rail,0xbfc3c2,[i-side*.014,b+dh/2,edge+k*.011],[.013,dh+.014,.016])
      m.box(rubber,0x262925,[i-side*.007,b+dh/2,edge-k*.001],[.007,dh,.009])
      m.box(rail,0xd1d8d8,[o+side*.008,b+dh/2,edge+k*.015],[.014,dh+.012,.013])
      m.box(enamel,yellow,[i-side*.017,b+.182,edge+k*.033],[.012,.171,.037])
      m.box(rail,0xd1d8d8,[i-side*.014,b+1.816,edge+k*.021],[.047,.069,.059])
      m.box(rail,0xbac2c3,[i-side*.013,b+.123,edge+k*.028],[.041,.22,.071])
      for(const h of [.183,.474,1.689,1.827]) {
        m.rod(trim,0x656762,[i-side*.021,b+h,edge+k*.047],[i-side*.024,b+h,edge+k*.047],.0051,6)
        m.rod(chrome,0xa8b2b3,[o+side*.011,b+h,edge+k*.021],[o+side*.017,b+h,edge+k*.021],.0041,6)
      }
      m.box(rail,0x9da6a7,[i-side*.012,top+.125,edge+k*.074],[.022,.137,.126])
      for(let j=0;j<6;j++)m.box(trim,0x424849,[i-side*.027,top+.083+j*.016,edge+k*.074],[.007,.006,.093])
      m.box(rail,0xa7a8a4,[i-side*.008,top+.18,edge+k*.236],[.011,.043,.031])
      m.box(lining,0xbfc0bc,[i+side*.0001,b+1.296,edge+k*.44],[.003,.886,.008])
      m.box(rail,0xbabcbf,[o+side*.01,top+.017,edge-k*.053],[.024,.029,.146])
    }
    m.sticker(sticker,placard.doorLabel,metal,z+D/2+.201,b+1.612,side*.174,.113)
    m.ring(rail,0xaeb4b1,metal,z+D/2+.201,b+1.612,.185,.125,.003,.005)
    m.box(rail,0xc2c7c5,[o+side*.014,top+.091,z],[.034,.029,D+.108])
    m.box(trim,0x444d52,[o+side*.016,top+.073,z],[.027,.01,D+.106])
    if(index===0)m.sticker(ink,placard.line,exterior,z+D/2+.234,b+1.459,-side*.176,.099)
  }
  if(m.detailed){
    m.sticker(sticker,placard.call,sideAt(i-side*.008),z-D/2-.19,b+1.57,side*.089,.14)
    const call=z-D/2-.19
    m.housing(trim,0x85898b,[i-side*.007,b+1.435,call],[.015,.144,.096],.007,'x')
    m.housing(gel,0xe6e1ce,[i-side*.02,b+1.435,call],[.024,.136,.09],.007,'x')
    m.rod(rail,0x8e8b84,[i-side*.032,b+1.46,call],[i-side*.037,b+1.46,call],.025,16)
    m.rod(rubber,0x232829,[i-side*.036,b+1.46,call],[i-side*.038,b+1.46,call],.02,16)
    m.rod(gel,0xb42521,[i-side*.038,b+1.46,call],[i-side*.047,b+1.46,call],.017,16,.014)
    for(let j=0;j<5;j++)m.box(rubber,0x282927,[i-side*.033,b+1.387+j*.007,call],[.002,.003,.032])
    for(const u of sides)for(const v of sides)m.rod(trim,0x686866,[i-side*.032,b+1.435+v*.05,call+u*.032],[i-side*.033,b+1.435+v*.05,call+u*.032],.003,6)
    m.sticker(monitor,screen.car,sideAt(o+side*.006),z-D/2-.216,b+1.706,-side*.127,.127)
    if(index===0)m.sticker(ink,placard.access,sideAt(o+side*.006),z+D/2+.236,b+1.662,-side*.212,.114)
  }
}
function crewSide(m:CoachMesh,f:TrainSpec,g:CarSpace,side:number){
  const {front,cabBack,eave,half}=g
  const b=f.floor, z0=front,z1=cabBack, o=side*half,i=side*(half-.115)
  const size=Math.min(.704,(z1-z0)*.55),dc=z1-size/2-.09
  panel(m,{z0,z1:dc-size/2,bottom:b-.225,top:eave,wy:b+1.302,ww:Math.max(.07,dc-size/2-z0-.08),wh:.906,
    radius:.055,outer:o,inner:i,skin:painted(f),color:f.body,inside:0xa7a491})
  panel(m,{z0:dc-size/2,z1:dc+size/2,bottom:b-.038,top:b+1.85,wy:b+1.238,ww:size-.187,wh:.915,
    radius:.048,outer:o-side*.013,inner:i,skin:painted(f),color:f.code==='A'?0xcccac1:f.body,inside:0xcac5b6})
  m.sheet(painted(f),f.body,sideAt(o),z1-.091,b-.225,z1,eave)
  m.sheet(painted(f),f.body,sideAt(o),dc-size/2,b-.225,dc+size/2,b-.038)
  m.sheet(painted(f),f.body,sideAt(o),dc-size/2,b+1.85,dc+size/2,eave)
  m.sheet(desk,0xb4ae9d,sideAt(i),dc-size/2,b+1.85,z1,eave)
  m.sheet(desk,0xb4ae9d,sideAt(i),dc+size/2,b,z1,b+1.85)
  m.ring(trim,0x515658,sideAt(o+side*.006),dc,b+.904,size+.022,1.904,.019,.013,sideAt(o-side*.014))
  m.box(chrome,0xd7dbe0,[o+side*.019,b+.713,dc-.11],[.036,.033,.178])
  m.box(rubber,0x22272d,[o,b+.043,dc],[.009,.088,.36])
  m.box(chrome,0xbfc6c8,[o+side*.011,b-.014,dc],[.061,.02,.418])
  for(const d of sides){
    const z=dc+d*(size/2+.04)
    m.tube(chrome,0xe2e6e7,[[o,b+.289,z],[o+side*.032,b+.32,z],[o+side*.032,b+1.13,z],[o,b+1.158,z]],.011)
  }
  if(!'IAE'.includes(f.code))stripe(m,f,o,front,cabBack)
}
export function sidesAndDoors(m:CoachMesh,f:TrainSpec,g:CarSpace,cab:boolean,reverse:boolean){
  const {front,back,cabBack,eave,half}=g
  const D=f.doorWidth,b=f.floor,finish=painted(f)
  for(const side of sides){
    const o=side*half,i=side*(half-.115)
    if(cab)crewSide(m,f,g,side)
    for(let j=0;j<=f.doors.length;j++){
      const a=j===0?(cab?cabBack:front):f.doors[j-1]+D/2
      const v=j===f.doors.length?back:f.doors[j]-D/2
      const len=v-a,mid=(a+v)/2,end=j===f.doors.length||j===0
      // Reserve a full door-leaf pocket on both sides so the panel never
      // slides across a clear saloon window, including the Tozai wide doors.
      const width=Math.max(.0,Math.min(len-D-.106,end?1.19:2.34))
      const wy=b+1.277
      const porthole=f.code==='M'&&end&&width>.74
      panel(m,{z0:a,z1:v,bottom:b-.225,top:eave,wy,ww:porthole?.73:width,wh:porthole?.73:.916,radius:porthole?.359:.054,
        outer:o,inner:i,skin:finish,color:f.body,inside:['G','M'].includes(f.code)?0xf0e6df:0xe7e9e6})
      stripe(m,f,o,a,v)
      if(f.code==='I'||f.code==='E'||f.code==='A'){
        const S=sideAt(o+side*.004)
        const color=f.code==='A'?0x85817f:f.band
        for(const d of sides){
          const start=d>0?mid+width/2:v-len,stop=d>0?v:mid-width/2
          m.sheet(paint,color,S,start,wy-.455,stop,wy+.455)
          if(f.code==='A'&&stop-start>.22)for(let h=0;h<4;h++){
            const line=sideAt(o+side*.006)
            const t=d>0?stop:start,y=wy+.346-h*.115
            m.sheet(paint,f.accent,line,t,y,t-d*(stop-start)*(.96-.159*h),y+.068)
          }
        }
      }
      if(len>.42) {
        m.box(rail,0xb9bfc0,[i-side*.002,b+.054,mid],[.014,.108,len])
        m.box(rubber,0x635f5d,[i-side*.012,b+.011,mid],[.012,.018,len])
      }
      if(width>.4){
        m.box(rail,0xd5dbdb,[i-side*.008,wy-.482,mid],[.039,.025,width+.057])
        if(m.detailed){
          if(!end)m.sticker(sticker,placard['ad'+((j+(side<0?1:3))%8)],sideAt(i-side*.004),v-.275,wy-.089,side*.258,.128)
          if(j===1)m.sticker(sticker,placard.map,sideAt(i-side*.004),a+.24,wy+.11,side*.32,.219)
          if(end)m.sticker(sticker,placard.access,sideAt(i-side*.006),mid,wy+.08,side*.327,.171)
        }
      }
      if(j===1||(!cab&&j===2)){
        const y=eave-.232
        m.box(rubber,0x172329,[o+side*.007,y,mid],[.015,.185,.738])
        m.sticker(ink,placard.destination,sideAt(o+side*.017),mid,y,-side*.651,.159)
      }
      if(j===1){
        // Small vitreous-enamel ownership plate alongside the destination LED.
        const z=mid+.642,y=eave-.26
        m.box(trim,0x60686b,[o+side*.006,y,z],[.013,.129,.378])
        m.sticker(ink,placard.operator,sideAt(o+side*.014),z,y,-side*.359,.117)
      }
      if(j===1&&m.detailed){
        m.sticker(f.code==='G'?glyph:ink,placard.number,sideAt(o+side*.005),mid,b+.195,-side*.415,.14)
      }
      if(j<f.doors.length)carDoor(m,f,g,side,f.doors[j],j,reverse)
    }
    roofBands(m,f,o,front,back,eave,cab?cabBack:undefined)
    m.box(trim,0x737c82,[o-side*.008,b-.222,(front+back)/2],[.024,.023,back-front])
    m.box(chrome,0xcad2d4,[o+side*.005,eave-.013,(front+back)/2],[.013,.024,back-front])
    for(const z of f.doors){
      m.box(trim,0x55595c,[o+side*.009,eave-.191,z+.915],[.019,.133,.077])
      m.box(reverse?rearLamp:doorLamp,0x8c2424,[o+side*.025,eave-.167,z+.915],[.021,.059,.042])
    }
  }
}

export function roof(m:CoachMesh,f:TrainSpec,g:CarSpace){
  const {eave,half,front,back,ceiling}=g
  const color=f.code==='G'?0xa52c29:f.code==='M'?0xd41424:'E'.includes(f.code)?0xa09a94:tint(f.body,.76)
  const crown=f.height-eave
  const cap=(a:number,z:number):V=>[half*Math.sin(a),eave+crown*Math.pow(Math.max(0,Math.cos(a)),.58),z]
  m.patch(painted(f),color,(u,v)=>cap((u-.5)*Math.PI,mix(front,back,v)),m.detailed?32:14,1)
  m.box(lining,0xe7e6e0,[0,ceiling+.016,(front+back)/2],[(half-.24)*2,.038,back-front])
  for(const sign of sides) {
    const p:V[]=[[sign*(half-.116),eave-.006,front],[sign*(half-.193),ceiling-.087,front],[sign*(half-.366),ceiling,front]]
    m.loft(lining,0xd5d5d1,p,p.map(([x,y])=>[x,y,back]))
    if(m.detailed) {
      for(let z=front+1.21;z<back-.62;z+=1.62){
        m.box(trim,0x69686a,[sign*.69,f.height-.014,z],[.771,.017,.032])
      }
    }
  }
}
