import type { TrainSpec } from './fleet'
import {pan as panCushion,back as backCushion} from './cushion-data'
import {
  CoachMesh, TAU, desk, flatAt, frit, light, lining, loop, mix, monitor, pane, plank, rail, rubber, sides, strap,
  sticker, tint, topAt, upholstery, vinyl, window, type UV, type V
} from './geometry'
import {placard,screen} from './printing'
import type {CarSpace} from './shell'

const inox=0xe0e3e1
const dark=0x24282c
const ivory=0xebe8e1
/** A thin formed end panel surrounding an actual glazing cut-out.
 * The opening is smaller in the curved armrests of the two third-rail fleets. */
function divider(m:CoachMesh,f:TrainSpec,g:CarSpace,s:number,z:number) {
  const point=(depth:number,height:number,dist=0):V=>[s*(g.half-depth),f.floor+height,z+dist]
  const skinColor=f.code==='M'?0x514036:f.code==='H'?0xe2bf92:f.code==='G'?0xf0dcd7:ivory
  const skin=f.code==='M'||f.code==='H'?plank:lining
  const wide='CYFZ'.includes(f.code)
  const oedo=f.code==='E'
  if(!m.detailed){
    m.fill(skin,skinColor,point,[[.116,.114],[.56,.145],[.66,.219],[.639,.554],[.54,.915],[.407,1.049],[.116,1.09]])
    return
  }
  const [lo,hi]=f.code==='G'?[.411,.946]:f.code==='M'?[.48,1.015]:f.code==='H'?[.216,.997]:
    oedo?[.319,1.008]:wide?[.164,1.047]:[.473,.764]
  const hasGlass=wide||oedo||'GMH'.includes(f.code)
  const outer=(h:number)=>{
    const t=(h-.112)/.978
    return .666-.116*t*t-.066*t**4-.139*t**14-.123*(1-Math.min(1,t*7))**3
  }
  const edge=wide?.0265:oedo?.071:.022
  const shape=(h:number)=>{
    const t=Math.max(0,Math.min(1,(h-lo)/(hi-lo)))
    const right=outer(h)-edge
    const round=Math.sqrt(Math.max(0,1-(2*t-1)**2))
    const rect=Math.sqrt(Math.max(0,1-(2*t-1)**12))
    let width=0
    if(hasGlass) {
      if(f.code==='G')width=.21*round
      else if(f.code==='M')width=(.086+.178*t)*round
      else if(f.code==='H')width=(.197+.134*t)*rect
      else if(oedo)width=.306*rect
      else width=(right-.195)*rect
    }
    return [Math.max(.153,right-width),right]
  }
  const heights=[.112,.138,.167,.211,.285,.4,.51,.61,.743,.886,.974,1.028,1.061,1.078,1.09]
  if(hasGlass)for(let j=0;j<=16;j++)heights.push(lo+(hi-lo)*(.5-.5*Math.cos(Math.PI*j/16)))
  const ys=Array.from(new Set(heights)).sort((a,b)=>a-b)
  const edgeAt=(d:number)=>{
    const rim=ys.map(h=>point(outer(h),h,d))
    return [point(.117,.112,d),...rim,point(.117,1.09,d)]
  }
  m.loft(rail,0xa2a7ac,edgeAt(-.011),edgeAt(.011),true)
  for(const k of sides){
    const depth=k*.011
    const inner=ys.map(y=>point(shape(y)[0],y,depth))
    const outerEdge=ys.map(y=>point(shape(y)[1],y,depth))
    m.loft(skin,skinColor,ys.map(y=>point(.117,y,depth)),inner)
    m.loft(skin,skinColor,outerEdge,ys.map(y=>point(outer(y),y,depth)))
  }
  m.tube(rail,inox,edgeAt(0),.013,7,true)
  if(hasGlass){
    const aperture=ys.filter(y=>y>=lo-.00001&&y<=hi+.00001)
    const left=aperture.map(y=>point(shape(y)[0],y))
    const right=aperture.map(y=>point(shape(y)[1],y))
    m.loft(f.code==='G'?pane:frit,0xb8c9cd,left,right)
    const lip=[...left,...right.slice(1,-1).reverse()]
    m.tube(rubber,0x2e3230,lip,.0096,6,true)
    for(const k of sides)m.tube(rail,inox,lip.map(([x,y,z])=>[x,y,z+k*.009]),.0038,4,true)
  }
}
/** Individual contoured seats with a recessed seam between cushions. */
function bench(m:CoachMesh,f:TrainSpec,g:CarSpace,s:number,a:number,b:number) {
  const count=Math.max(1,Math.round((b-a)/.457)),step=(b-a)/count
  const x=(d:number)=>s*(g.half-d)
  const floor=f.floor
  m.box(lining,0x756f68,[x(.297),floor+.305,(a+b)/2],[.346,.134,b-a])
  m.box(rail,0xc2c8ca,[x(.431),floor+.338,(a+b)/2],[.272,.031,b-a+.014])
  const seat:UV[]=[[.15,.371],[.478,.371],[.551,.378],[.589,.393],[.606,.422],[.593,.442],[.558,.454],[.444,.447],[.265,.427],[.175,.429]]
  const back:UV[]=[[.209,.401],[.247,.446],[.246,.507],[.202,.705],[.184,.773],[.157,.811],[.12,.807],[.116,.777],[.116,.409]]
  if(m.detailed) {
    for(let j=0;j<count;j++){
      const z=mix(a,b,j/count),end=mix(a,b,(j+1)/count)
      m.upholsteredPad(panCushion,f.seat,s,g.half,floor,z,end)
      m.upholsteredPad(backCushion,f.back,s,g.half,floor,z,end)
    }
  } else {
    // Retain the original low-detail extrusions in the unoccupied cars.
    for(const [profile,color] of [[seat,f.seat],[back,f.back]] as const){
      const row=(z:number)=>profile.map(([d,y]):V=>[x(d),floor+y,z])
      m.loft(upholstery,color,row(a),row(b))
    }
  }
  divider(m,f,g,s,a-.005);divider(m,f,g,s,b+.005)
  if(!m.detailed)return
  // S-curved brushed steel stanchions terminate at the luggage rack.
  const poles=count>5?[a+step*2,b-step*2]:count>=3?[(a+b)/2]:[]
  const rack=g.half*.54
  for(const z of poles) {
    const p:V[]=[[x(.437),floor+.337,z],[x(.571),floor+.324,z],[x(.629),floor+.342,z],
      [x(.672),floor+.393,z],[x(.683),floor+.591,z],[x(.685),floor+.831,z],
      [x(.657),floor+1.081,z],[x(.608),floor+1.32,z],[s*rack,floor+1.738,z]]
    m.tube(rail,inox,p,.015,8)
    m.rod(rail,0xbabfc2,[s*rack,floor+1.735,z-.021],[s*rack,floor+1.735,z+.021],.025,8)
  }
  for(const z of [a,b]){
    m.rod(rail,inox,[x(.119),floor+1.755,z],[s*rack,floor+1.755,z],.013,7)
  }
  m.rod(rail,inox,[s*rack,floor+1.745,a],[s*rack,floor+1.745,b],.018,10)
  m.tube(rail,inox,[[x(.115),floor+1.748,a],[s*rack,floor+1.757,a],[s*rack,floor+1.757,b],[x(.116),floor+1.748,b]],.009,7)
  for(let k=1;k<7;k++){
    const h=mix(rack,g.half-.124,k/7)
    m.rod(rail,0xbabfc2,[s*h,floor+1.753,a],[s*h,floor+1.753,b],.006,5,.006,false)
  }
  for(const z of [a,b]) {
    const shape:UV[]=[[rack-.031,1.735],[g.half-.12,1.717],[g.half-.12,2.012],[g.half-.274,1.884],[rack,1.848]]
    m.fill(lining,0xe2e0dc,(x,y)=>[s*x,floor+y,z],shape)
  }
  // Fit genuine 2:1 landscape cards along the inclined upper rail. Leave
  // narrow unprinted margins rather than stretching the design into the bay.
  const n=Math.max(1,Math.round((b-a)/.564)), pitch=(b-a)/n
  const width=Math.min(.538,pitch-.018),height=width*.5
  const angle=Math.atan2(.172,.211)
  const u=Math.sin(angle)*height*.5,v=Math.cos(angle)*height*.5
  const top=x(.243+u),bottom=x(.243-u),yc=floor+1.9185
  m.quad(lining,0xd8d7d2,[top+s*.005,yc+v,a],[top+s*.005,yc+v,b],[bottom+s*.005,yc-v,b],[bottom+s*.005,yc-v,a])
  for(let j=0;j<n;j++){
    const mid=a+(j+.5)*pitch,near=mid-width*.5,far=mid+width*.5
    const start=s>0?near:far,end=s>0?far:near
    m.card(sticker,placard['ad'+((j+Math.floor(a+10)+(s>0?0:4))%8)],
      [top,yc+v,start],[top,yc+v,end],[bottom,yc-v,end],[bottom,yc-v,start])
  }
  m.rod(rail,inox,[top,yc+v,a],[top,yc+v,b],.006,6)
  m.rod(rail,inox,[bottom,yc-v,a],[bottom,yc-v,b],.006,6)
}

function handle(m:CoachMesh,f:TrainSpec,x:number,railY:number,z:number,id:number) {
  const side=Math.sign(x)
  const theta=.32*side+.11*Math.cos(z*5.21)+.085*Math.sin(id*4.15)
  const cx=x-.01*Math.sin(z*14),cz=z+.005*Math.cos(z*3.9)
  const stem=railY-.162-.006*Math.sin(id*2.07)-(id<4?.012:0)
  const point=(a:number,b:number):V=>[cx+a*Math.cos(theta),stem+b,cz+a*Math.sin(theta)]
  const shape:UV[]=f.code==='M'?Array.from({length:16},(_,i)=>[.063*Math.sin(TAU*i/16),-.065+.066*Math.cos(TAU*i/16)]):
    [[-.017,.002],[.017,.002],[.063,-.077],[.069,-.091],[.066,-.106],[.055,-.115],[-.055,-.115],[-.066,-.106],[-.069,-.091],[-.063,-.077]]
  m.tube(loop,f.grip,shape.map(([a,b])=>point(a,b)),.0091,8,true)
  const strapColor='MYF'.includes(f.code)?0x39312f:0xe0ddd5
  m.box(strap,strapColor,[(cx+x)/2,(railY+stem)/2,z],[.012,railY-stem,.026])
  m.box(loop,tint(f.grip,.83),[cx,stem+.004,cz],[.033,.023,.036])
  m.rod(loop,0x9a9c9a,[cx-.011,stem+.038,cz],[cx+.011,stem+.038,cz],.0045,6)
  m.rod(rail,inox,[x,railY,z-.015],[x,railY,z+.015],.021,6)
}

function overhead(m:CoachMesh,f:TrainSpec,g:CarSpace) {
  const {front,back,cabBack,ceiling}=g,b=f.floor
  const len=back-front,mid=(back+front)/2
  const lead=cabBack+.099,end=back-.09
  const stripX=Math.min(.571,g.half*.455)
  const t=ceiling-.032
  const interval=Math.round((end-lead)/2.18)
  for(const s of sides) {
    const x=s*stripX
    m.box(rail,0xa3a39b,[x,t,mid],[.192,.044,len-.104])
    for(let i=0;i<interval;i++) {
      const a=mix(lead,end,i/interval)+.038,v=mix(lead,end,(i+1)/interval)-.038
      const col=f.code==='G'?0xffeee0:0xf6f8fd
      m.box(light,col,[x,t-.025,(a+v)/2],[.139,.023,v-a])
      if(m.detailed){
        for(const q of sides){
          m.box(rail,0x94999a,[x+q*.075,t-.027,(a+v)/2],[.008,.027,v-a])
          m.box(rail,0xc9c9c4,[x,t-.021,q<0?a:v],[.159,.037,.018])
        }
      }
    }
    m.box(lining,0xc2c3c0,[s*.232,t+.011,mid],[.119,.022,len-.1])
    m.box(rubber,0x52565a,[s*.232,t-.005,mid],[.104,.013,len-.13])
    for(let j=0;j<3;j++)m.box(rail,0x999da2,[s*(.198+j*.034),t-.012,mid],[.013,.014,len-.13])
    if(!m.detailed)continue
    const railX=s*(stripX-.054),railY=b+(f.code==='E'?1.842:1.89)
    m.rod(rail,inox,[railX,railY,lead],[railX,railY,end],.016,9)
    const straps=Math.round((end-lead)/.346)
    for(let j=0;j<straps;j++) {
      const z=mix(lead,end,(j+.5)/straps)
      handle(m,f,railX,railY,z,j)
    }
    for(let j=0;j<=interval;j++){
      const z=mix(lead,end,j/interval)
      m.tube(rail,inox,[[railX,railY,z],[s*.394,railY+.062,z],[s*.331,ceiling,z]],.014,7)
      m.box(rail,0xc1c6c8,[s*.331,t-.009,z],[.081,.044,.067])
      m.rod(rail,inox,[railX,railY,z-.023],[railX,railY,z+.023],.024,7)
    }
  }
  if(!m.detailed)return
  for(let i=0;i<=interval*3;i++){
    const z=mix(lead,end,i/(interval*3))
    m.box(rail,0xb4b6b7,[0,t,z],[.33,.01,.011])
  }
  for(let i=0;i<interval;i++){
    const z=mix(lead,end,(i+.51)/interval)
    m.housing(lining,0xc2c2bc,[0,t-.021,z],[.347,.034,.684],.018,'y')
    m.box(rubber,0x484b4b,[0,t-.042,z],[.287,.016,.612])
    for(let j=0;j<15;j++)m.box(rail,0xbcbeb8,[0,t-.051,z-.281+j*.04],[.287,.017,.018])
    for(const d of sides)m.box(rail,0xa6a9ab,[d*.074,t-.063,z],[.012,.007,.612])
    if(i%2===0){
      m.rod(lining,0xd6dad6,[0,t-.06,z+.541],[0,t-.014,z+.541],.071,12)
      m.rod(rubber,0x272d30,[0,t-.092,z+.541],[0,t-.053,z+.541],.038,12,.052)
      m.rod(lining,0x8f9da6,[0,t-.094,z+.541],[0,t-.089,z+.541],.013,8)
    }
  }
  const count=Math.round((end-lead)/3.37)
  for(let i=0;i<count;i++) {
    const z=mix(lead,end,(i+.63)/count),top=ceiling-.058,bottom=top-.317
    m.rod(rail,inox,[-.443,top+.008,z],[.443,top+.008,z],.018,8)
    for(const s of sides) {
      m.box(rail,0xced2d1,[s*.313,ceiling-.026,z],[.025,.069,.027])
      // Genuine double-sided cards; each face is readable from the aisle.
      m.sticker(sticker,placard['ad'+((2*i+(s>0?3:2))%8)],flatAt(z+s*.002),0,(top+bottom)/2,s*.638,.317)
      m.box(rail,0xd1d8d8,[s*.284,top-.004,z],[.036,.037,.017])
    }
    m.box(rail,0x75807d,[0,bottom,z],[.648,.009,.007])
  }
}
function endWall(m:CoachMesh,f:TrainSpec,g:CarSpace,z:number,cab:boolean,side:number){
  const S=flatAt(z)
  const b=f.floor,w=g.half-.112,hi=g.ceiling
  const shade=cab?0xe4e2d9:0xe2e2df
  const y=b+1.317,lo=y-.428,up=y+.428
  m.sheet(lining,shade,S,-w,b,w,lo)
  m.sheet(lining,shade,S,-w,up,w,hi)
  m.sheet(lining,0xd6d7d0,S,-w,b,w,b+.056)
  const openings=cab?[[-w+.093,-.398],[-.244,.244],[.398,w-.093]]:[[-.294,.294]]
  let last=-w
  for(const [l,r] of openings){
    m.sheet(lining,shade,S,last,lo,l,up)
    const inner=flatAt(z+.012*side)
    m.ring(rail,0xbfc5c9,S,(l+r)/2,y,r-l,.856,.002,.019,inner,.027,3)
    m.ring(rubber,dark,inner,(l+r)/2,y,r-l-.038,.818,.027,.018,S,.018,3)
    m.round(window,cab?0x152a33:0x314352,S,(l+r)/2,y,r-l-.073,.782,.018,4)
    if(cab)m.box(rail,0xaeb1ac,[(l+r)/2,lo+.148,z+side*.032],[r-l+.018,.023,.027])
    last=r
  }
  m.sheet(lining,shade,S,last,lo,w,up)
  m.ring(rail,0x959f9e,flatAt(z+side*.006),0,b+.97,.729,1.934,.032,.018)
  m.box(rail,inox,[.291,b+.873,z+side*.041],[.033,.4,.034])
  m.box(rail,0x959c9f,[0,b+.113,z+side*.011],[.678,.194,.016])
  if(m.detailed){
    if(cab)m.sticker(sticker,placard.staff,flatAt(z+side*.009),0,b+1.817,.32,.123)
    m.sticker(monitor,screen.carLabel,flatAt(z+side*.012),side*.661,b+1.831,side*.214,.097)
    if(!cab){
      for(const s of sides){
        m.sticker(sticker,placard['ad'+(s>0?4:7)],flatAt(z+side*.01),s*.744,b+1.355,side*.547,.272)
        m.sticker(sticker,placard.label,flatAt(z+side*.01),s*.744,b+.971,side*.365,.239)
      }
    }
  }
}
export function passengerSpace(m:CoachMesh,f:TrainSpec,g:CarSpace,cab:boolean){
  const {front,back,cabBack,half}=g
  const b=f.floor,w=half-.11
  // Interior deck and threshold strips. Directional vinyl reflections are in coatings.ts.
  const floor=topAt(b)
  m.sheet(vinyl,f.deck,floor,-w,front,w,back)
  if(m.distant) {
    for(const s of sides){
      for(let i=0;i<f.doors.length-1;i++){
        const a=f.doors[i]+f.doorWidth/2+.101,v=f.doors[i+1]-f.doorWidth/2-.101
        m.box(upholstery,f.seat,[s*(w-.251),b+.412,(a+v)/2],[.473,.073,v-a])
        m.box(upholstery,f.back,[s*(w-.086),b+.607,(a+v)/2],[.141,.393,v-a])
      }
      m.box(light,0xfff7ee,[s*.55,g.ceiling-.045,(back+cabBack)/2],[.14,.034,back-cabBack])
    }
    m.sheet(lining,ivory,flatAt(back-.028),-w,b,w,g.ceiling)
    m.sheet(cab?desk:lining,cab?0x383e45:ivory,flatAt(cabBack),-w,b,w,g.ceiling)
    return
  }
  for(const s of sides) {
    m.sheet(vinyl,tint(f.deck,.76),topAt(b+.002),s*.728,front,s*w,back)
    m.sheet(rubber,tint(f.deck,.72),topAt(b+.001),s*.51,front,s*.513,back)
    for(const z of f.doors){
      const width=f.doorWidth+.077
      if(f.code==='E')m.sheet(vinyl,0xdfb338,topAt(b+.004),s*.691,z-width/2,s*w,z+width/2)
      m.sheet(vinyl,0xecc24b,topAt(b+.005),s*(w-.049),z-width/2,s*w,z+width/2)
      if(m.detailed&&s>0) {
        const y=b+.0025
        m.ring(rail,0xb9bcbf,topAt(y),0,z,.893,.568,.01,.009)
        for(const k of sides)m.sheet(rail,0x979ea1,topAt(y),k*.416,z-.064,k*.381,z+.064)
      }
    }
    for(let i=0;i<f.doors.length-1;i++) {
      const a=f.doors[i]+f.doorWidth/2+.111,v=f.doors[i+1]-f.doorWidth/2-.111
      bench(m,f,g,s,a,v)
    }
    const last=f.doors.at(-1)!+f.doorWidth/2+.111
    if(s>0&&back-.17-last>.37)bench(m,f,g,s,last,back-.17)
    else {
      m.rod(rail,inox,[s*(w-.045),b+.824,last],[s*(w-.045),b+.824,back-.16],.014)
      m.rod(rail,inox,[s*(w-.045),b+.668,last],[s*(w-.045),b+.668,back-.16],.014)
    }
  }
  overhead(m,f,g)
  endWall(m,f,g,back-.027,false,-1)
  endWall(m,f,g,cabBack,cab,1)
}
