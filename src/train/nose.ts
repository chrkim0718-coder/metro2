import { Group } from 'three'
import type { TrainSpec } from './fleet'
import {
  CoachMesh, alloy, chrome, clamp, gel, glassNote, glyph, ink, led, light, mix, paint, pane, rubber, sides,
  trim, type Coatings, type Finish, type Surface, type V
} from './geometry'
import { painted, type CarSpace } from './shell'
import {placard} from './printing'

interface FaceStyle {
  width:number
  curve:number
  rake:number
  /** Outer limits of the center escape door, measured on the mask. */
  seams:[number,number]
}
const oval:FaceStyle={width:.926,curve:.207,rake:.058,seams:[-.114,.446]}
const styles:Record<string,FaceStyle>={
  G:{width:.997,curve:.256,rake:.013,seams:[-.067,.514]},
  M:{width:.966,curve:.202,rake:.09,seams:[-.085,.509]},
  H:{width:.988,curve:.20,rake:.055,seams:[-.059,.474]},
  T:{width:.93,curve:.14,rake:.058,seams:[-.107,.449]},
  C:{width:.929,curve:.178,rake:.096,seams:[-.085,.436]},
  Y:oval,F:oval,Z:oval,
  N:{width:.976,curve:.188,rake:.048,seams:[-.086,.462]},
  A:{width:.912,curve:.131,rake:.174,seams:[.24,.995]},
  I:{width:.922,curve:.023,rake:.013,seams:[-.034,.535]},
  S:{width:.941,curve:.067,rake:.04,seams:[.431,.996]},
  E:{width:.996,curve:.263,rake:.019,seams:[.305,.993]},
  L2:oval
}
type Profile=(x:number)=>number
export const drivingSide=(f:TrainSpec)=>(f.code==='E'||f.code==='L2')?-1:1
const maskBlack=0x151c25
const undercoat=0x080d13
const brightMetal=0xc9d1d1
const darkMetal=0x444b50

/** A 12-600 series light pocket. The sheet metal stops at a capsule-shaped
 * opening. Its folded lip, rubber seal, reflectors and lenses sit behind it. */
function oedoPocket(m:CoachMesh,S:(depth?:number)=>Surface,side:number,
                   b:number,low:Profile,band:number,rear:boolean){
  const cx=side*.927,cy=b-.022,base=b-.225
  const size=m.detailed?36:16
  const section=(extent:number,r:number,rise:number,depth:number,u:number,q:number):V=>{
    const dx=extent*Math.sin((u-.5)*Math.PI)
    const round=Math.max(0,Math.abs(dx)-extent+r)
    const edge=Math.sqrt(Math.max(0,r*r-round*round))
    return S(depth)(cx+dx,cy+rise+q*edge)
  }
  const pocket:Finish=[.267,.12,.477,1]
  const shadow:Finish=[.31,.08,.24,1]
  for(const q of sides){
    const edge=(u:number)=>section(.239,.132,0,0,u,q)
    m.patch(paint,band,(u,v)=>{
      const pt=edge(u)
      const x=-pt[0]
      return S()(x,mix(pt[1],q<0?base:low(x),v))
    },size,2)
    const arc=(extent:number,r:number,rise:number,depth:number)=>{
      const path:V[]=[]
      for(let j=0;j<=size;j++)path.push(section(extent,r,rise,depth,j/size,q))
      return path
    }
    const mouth=arc(.239,.132,0,0)
    const bevel=arc(.232,.125,.001,.003)
    const inner=arc(.205,.101,.008,-.041)
    const seal=arc(.193,.089,.011,-.052)
    const back=arc(.185,.082,.011,-.059)
    m.loft(pocket,0xe8588f,mouth,bevel)
    m.loft(q<0?pocket:shadow,q<0?0xe34383:0x831b4e,bevel,inner)
    m.loft(paint,0x68253e,inner,seal)
    m.loft(rubber,0x13171d,seal,back)
    const mid=back.map(([x]):V=>S(-.062)(-x,cy+.011))
    m.loft(trim,0x272c34,back,mid)
  }
  for(const q of sides){
    const x=cx+q*side*.078,y=cy+.011
    const lit=rear?q>0:q<0
    const axis=(depth:number)=>S(depth)(x,y)
    const n=m.detailed?24:12
    m.rod(rubber,0x0d1216,axis(-.076),axis(-.047),.077,n)
    m.rod(chrome,0xd4d6dc,axis(-.048),axis(-.037),.069,n,.064)
    m.rod(trim,0x4b525b,axis(-.036),axis(-.029),.06,n)
    m.rod(lit?led:gel,lit?(rear?0xfc1527:0xfffaf2):0x69717a,axis(-.028),axis(-.02),.055,n,.051)
    if(m.detailed){
      for(let i=-3;i<=3;i++){
        const a=Math.sqrt(.048**2-(i*.012)**2)*.707,h=i*.0085
        m.rod(lit?light:trim,lit?(rear?0xff2630:0xfff7ec):0x2a323b,
          [axis(-.019)[0]-a+h,y-a-h,axis(-.019)[2]],
          [axis(-.019)[0]+a+h,y+a-h,axis(-.019)[2]],.003,5)
      }
    }
  }
}

/** Actual apertures are cut between the sill, pillars and header. Every
 * layer conforms to the bodyshell, including the lights, LED masks and wipers. */
export function nose(m:CoachMesh,f:TrainSpec,g:CarSpace,rear:boolean) {
  const {code:c,body,band,accent,floor:b}=f
  const style=styles[c]??oval,h=g.half,w=h*style.width,front=-f.length/2+.135
  const sign=drivingSide(f),base=b-.225,skin=painted(f)
  const face = (x:number,y:number) => {
    const n=Math.abs(x)/h
    const corner=clamp((n-.70)/.30)
    const curve=style.curve*(.29*n*n+.23*n**6+.48*(1-Math.sqrt(1-.999*corner*corner)))
    const rake=style.rake*((y-b)/2)**2
    return front+curve+rake
  }
  const S=(depth=0):Surface=>(x,y)=>[sign*x,y,face(x,y)-depth]
  const cap=(x:number)=>g.eave+(f.height-g.eave)*Math.pow(Math.max(0,1-(x/h)**2),.29)
  const top=(x:number)=>{
    const q=Math.abs(x/w)
    switch(c) {
      case 'G':return g.eave-.007
      case 'M':return f.height-.075-.073*q*q-.273*q**9
      case 'N':return cap(x)-.118-.072*q**8
      case 'S':return cap(x)-.097-.057*q**8
      case 'I':return f.height-.119-.13*clamp((q-.913)/.087)
      case 'E':return cap(x)-.144
      default:return cap(x)-.014-.074*q**7
    }
  }
  const low=(x:number)=>{
    const q=Math.abs(x/w)
    switch(c) {
      case 'G':return b+.586
      case 'M':return b+.329+.19*q*q+.52*q**5
      case 'H':return b+.695+.03*q*q
      case 'T':return b+.146
      case 'C':return b+.61+.322*q*q+.113*q**6
      case 'F':case 'Y':case 'Z':case 'L2':return b+.677+.064*q*q+.39*q**8
      case 'N':return b+.66+.021*q*q
      case 'E':return b+.663+.011*q*q
      case 'S':return b+.73
      case 'I':return b+.023
      case 'A':return b-.153
      default:return b+.664
    }
  }
  const head=(x:number)=>Math.min(top(x)-.057,g.eave-(c==='G'?.258:c==='M'?.174:c==='E'?.213:.217))
  const sill=(x:number)=>{
    const q=Math.abs(x/w)
    switch(c){
      case 'G':return b+.717
      case 'M':return b+.768+.115*q*q+.214*q**6
      case 'H':return b+.856+.034*q*q
      case 'T':return b+.747+.293*clamp((q-.61)/.399)
      case 'C':return low(x)+.072
      case 'Y':case 'Z':case 'F':case 'L2':return b+.909+.041*q*q+.044*q**6
      case 'A':return b+.727+.15*q*q
      case 'S':return b+.762
      case 'E':return b+.726
      default:return b+.773
    }
  }
  type Bound=Profile|number
  function strip(mat:Finish,color:number,x0:number,x1:number,y0:Bound,y1:Bound,depth=0,n=24,k=1) {
    const surface=S(depth)
    m.patch(mat,color,(u,v)=>{
      const x=mix(x0,x1,u),a=typeof y0==='number'?y0:y0(x),b=typeof y1==='number'?y1:y1(x)
      return surface(x,mix(a,b,v))
    },m.detailed?n:Math.max(2,Math.ceil(n/2)),k)
  }
  const lowerColor=c==='E'?band:c==='I'?band:body
  const topColor=c==='G'?band:c==='I'?band:c==='E'?band:body
  const rimColor=c==='I'||c==='T'||c==='Y'||c==='F'||c==='Z'?band:body
  const mask=c==='G'?0x241d22:c==='H'?0x14212d:maskBlack
  if(c==='E'){
    // Clear the coupling head and two optical wells before closing the fascia.
    const cut=.394
    strip(paint,band,-cut,cut,base+.15,low,0,16,3)
    strip(rubber,0x10131a,-cut,cut,base-.01,base+.151,-.119,12)
    m.quad(trim,0x484550,S()(-cut,base+.15),S()(cut,base+.15),S(-.12)(cut,base+.15),S(-.12)(-cut,base+.15))
    for(const d of sides){
      strip(paint,band,d*cut,d*.688,base,low,0,8,3)
      strip(paint,band,d*1.166,d*w,base,low,0,10,3)
      m.quad(trim,0x462534,S()(cut*d,base),S()(cut*d,base+.15),S(-.12)(cut*d,base+.15),S(-.12)(cut*d,base))
      oedoPocket(m,S,d,b,low,band,rear)
    }
    strip(alloy,0xdadbd6,-w,w,x=>low(x)-.029,low,.01,54)
  }else strip(c==='I'?paint:skin,lowerColor,-w,w,base,low,0,42,3)
  strip(c==='I'||c==='E'?paint:skin,topColor,-w,w,top,cap,0,44,2)
  for(const d of sides){
    strip(c==='I'?paint:skin,rimColor,d*w,d*h,base,cap,0,10,8)
    const x=h*d
    m.patch(skin,body,(u,v)=>{
      const y=mix(base,g.eave,v)
      return [sign*x,y,mix(face(x,y),g.front,u)]
    },1,6)
    if(c==='G') {
      for(const [lo,hi,col] of [[.467,.52,band],[.52,.555,0xfff2d5]]) {
        m.patch(paint,col,(u,v)=>{
          const y=b+mix(lo,hi,v)
          return [sign*(x+d*.003),y,mix(face(x,y)-.001,g.front,u)]
        },1,1)
      }
    }
  }
  m.patch(c==='G'||c==='E'||c==='I'?paint:skin,topColor,(u,v)=>{
    const x=Math.sin((u-.5)*Math.PI)*h,y=cap(x)
    return [x*sign,y,mix(face(x,y),g.front,v)]
  },42,2)
  m.patch(trim,darkMetal,(u,v)=>{
    const x=mix(-h,h,u)
    return [x,base,mix(face(x,base),g.front,v)]
  },30,1)
  // Header, anti-glare pillars and metal/rubber window flange.
  const [l,r]=style.seams.map(x=>x*w)
  const centerHeader=c==='I'||c==='A'||c==='E'||c==='M'
  const bounds=[-w,l,...(r<.97*w?[r]:[]),w]
  for(let i=1;i<bounds.length;i++){
    const left=bounds[i-1],right=bounds[i]
    const a=left+(i===1?.048:.032),v=right-(i===bounds.length-1?.048:.032)
    const edge=i===1||i===bounds.length-1
    const raisedHead=(x:number)=>i===2&&!centerHeader&&c!=='S'?Math.min(top(x)-.043,head(x)+.234):head(x)
    const y0=(x:number)=>Math.min(raisedHead(x)-.24,Math.max(sill(x),low(x)+.028))
    strip(paint,mask,left,right,low,y0,0,16,2)
    strip(paint,mask,left,right,raisedHead,top,0,16,2)
    strip(paint,mask,left,a,y0,raisedHead,0,3,3)
    strip(paint,mask,v,right,y0,raisedHead,0,3,3)
    const seal=.023
    for(const [margin,fg] of [[0,0x707577],[.009,undercoat]] as const){
      const dx=seal-margin
      strip(trim,fg,a+margin,v-margin,x=>y0(x)+margin,x=>y0(x)+seal,.002+margin,15)
      strip(trim,fg,a+margin,v-margin,x=>raisedHead(x)-margin,x=>raisedHead(x)-seal,.002+margin,15)
      for(const x of [a+margin,v-seal])strip(trim,fg,x,x+dx,y0,raisedHead,.002+margin,1,3)
    }
    strip(pane,0x142537,a+seal,v-seal,x=>y0(x)+seal,x=>raisedHead(x)-seal,0,edge?16:8,4)
    // Short anti-glare sun visor behind the front window.
    if(i===1)strip(rubber,0x122027,a+seal,v-seal,x=>raisedHead(x)-.074,x=>raisedHead(x)-.024,-.035,12)
  }
  const doorBase=c==='E'?b+.151:base+.032
  for(const x of [l,r]) {
    if(x>h*.96)continue
    strip(rubber,0x242426,x-.006,x+.006,doorBase,x=>top(x)-.012,.014,1,6)
    strip(chrome,0x858986,x+.006,x+.009,doorBase+.006,x=>top(x)-.037,.0145,1,6)
  }
  if(c==='E'){
    strip(trim,0x332730,l,w-.054,doorBase-.004,doorBase+.007,.012,24)
    strip(trim,0x342b2c,w-.058,w-.05,doorBase,x=>low(x)-.021,.014,2)
  }else strip(trim,0x393637,l,Math.min(r,w-.012),base+.029,base+.041,.012,10)
  if(c==='G'){
    strip(paint,0xfff2d5,-w,w,b+.519,b+.555,.011,42)
    strip(paint,band,-w,w,b+.467,b+.519,.011,42)
  }
  if(c==='T'||c==='M'||c==='N'||c==='G'||c==='S'){
    const anti=c==='N'?b-.12:b-.115
    for(let j=0;j<(c==='N'?2:3);j++){
      const y=anti+j*.034
      strip(c==='M'?paint:chrome,c==='M'?0x9b1824:0x9a9d99,-h+.03,h-.03,y-.014,y+.014,.012,36)
      strip(trim,0x393b3e,-h+.03,h-.03,y-.019,y-.013,.016,36)
    }
  }
  if(c==='T') {
    strip(paint,band,-w,w,b-.019,b+.079,.007)
    strip(paint,accent,-w,w,b+.079,b+.12,.007)
    strip(paint,0xffffff,-w,w,b+.12,b+.144,.007)
  }
  if(c==='H'){
    strip(alloy,0x859199,-w,w,b+.152,b+.675,.008)
    strip(paint,accent,-w*.91,w*.91,b+.20,b+.219,.022)
    strip(paint,0xbfc9d2,-w*.918,w*.918,b+.328,b+.427,.026)
  }
  if(c==='C'){
    const j=w*.844
    strip(paint,band,-j,j,b+.031,low,.008)
    strip(paint,accent,-j,j,x=>low(x)-.169,x=>low(x)-.054,.013)
    strip(paint,0x068679,-j,j,b+.026,b+.225,.013)
  }
  if('FYZ'.includes(c)){
    const baseTint=c==='Z'?b+.28:b+.359
    strip(paint,band,-w*.704,w*.704,baseTint,low,.009)
    strip(paint,accent,-w*.704,w*.704,c==='Z'?b+.027:b+.291,baseTint,.009)
    for(const d of sides){
      strip(paint,band,d*w*.704,d*w,baseTint,low,.005)
    }
  }
  if(c==='N'){
    strip(paint,band,-h,h,b-.072,b+.056,.012)
    strip(paint,0xf2f1ec,-h,h,b+.056,b+.119,.012)
    strip(paint,accent,-h,h,b+.119,b+.194,.012)
    strip(paint,0x46656a,-h,h,b+.077,b+.093,.016)
  }
  if(c==='S'){
    strip(paint,band,-w,w,b+.241,b+.614,.009)
    strip(paint,accent,-w,w,b+.614,b+.728,.009)
    strip(paint,0xf8f7ed,-w,w,b+.159,b+.241,.009)
  }
  if(c==='A'){
    for(const d of sides){
      m.patch(paint,band,(u,v)=>{
        const y=mix(base,top(w),v),x=d*w*(.756+.217*v+.043*u)
        return S(.014)(x,y)
      },1,16)
      m.patch(paint,body,(u,v)=>{
        const y=mix(base,top(w),v),x=d*w*mix(.799+.217*v,1.019,u)
        return S(.015)(x,y)
      },6,8)
    }
  }
  // LED signs are mounted on the curved header. Subdivide to avoid a flat
  // panel floating above or slicing through the ends of a bowed front.
  const signCard=(rect:[number,number,number,number],x:number,y:number,width:number,height:number,depth=.031)=>{
    const [tx,ty,tw,th]=rect,edge=S(depth)
    const n=8
    for(let i=0;i<n;i++){
      const x0=x+width/2-sign*width*i/n-(sign<0?width:0),x1=x0-sign*width/n
      const finish=rect===placard.number?glyph:rect===placard.emblem?glassNote:ink
      m.card(finish,[tx+tw*i/n,ty,tw/n,th],edge(x0,y+height/2),edge(x1,y+height/2),edge(x1,y-height/2),edge(x0,y-height/2))
    }
  }
  const displayY=head(0)+(c==='G'?.122:.138)
  const split=['I','M','A','E'].includes(c)
  const dx=split?-.208:-.55*w, dw=split?1.082:.848*w
  signCard(placard.destination,dx,displayY,dw,c==='G'?.209:.239)
  const sx=split?.517:.704*w
  signCard(placard.service,sx,displayY,split?.317:.354,c==='G'?.173:.196)
  if(c==='G')signCard(placard.number,(l+r)/2,b+.177,.388,.127)
  else if(c==='M')signCard(placard.number,(l+r)/2,b+.858,.391,.127)
  else if(c==='E')signCard(placard.number,-.285,b+.829,.455,.122)
  else if(c==='I'||c==='A')signCard(placard.number,-.83,b+1.769,.434,.103)
  else if(c==='S')signCard(placard.number,.912,b+.677,.382,.101)
  else if(c==='N')signCard(placard.number,(l+r)/2,displayY,.486,.161)
  else signCard(placard.number,(l+r)/2,b+(c==='C'?.327:c==='T'?.355:.539),.422,.12)
  if(c==='A'||c==='I')signCard(placard.emblem,-.552,b+1.768,.104,.104)
  if(c==='E')signCard(placard.emblem,.737,b+.414,.14,.14)
  if(c==='S')signCard(placard.emblem,.937,b+.418,.18,.18)
  // Paired linkage and swept-rubber windscreen blades.
  const wipe=(x:number,y:number,dx:number,len:number)=>{
    const p=S(.044)
    const x0=x+.042,y0=y+.054,mx=x+dx*.81,my=y+len*.52
    m.rod(trim,darkMetal,S(.016)(x,y),p(x,y),.031,9)
    m.tube(trim,0x191f23,[p(x,y),p(x0,y0),p(mx,my)],.012,6)
    m.tube(trim,0x454c4e,[p(x+.052,y),p(x0+.044,y0),p(mx+.016,my)],.0068,6)
    m.tube(rubber,0x12171a,[p(mx-.069,my-len*.375),p(mx,my),p(mx+.13,my+len*.455)],.013,6)
    m.rod(trim,0x6d7171,p(mx-.033,my-.093),p(mx+.018,my+.073),.008,6)
    if(m.detailed){
      const q=S(.054)
      m.rod(chrome,brightMetal,p(x,y),q(x,y),.017,8)
      m.rod(trim,0x20252a,S(.047)(mx,my),S(.065)(mx,my),.014,8)
      m.tube(trim,0x48494c,[q(mx-.062,my-len*.375),q(mx-.024,my-.084),q(mx,my),q(mx+.13,my+len*.455)],.0055,5)
      m.rod(trim,0x172023,q(mx-.039,my-.164),q(mx+.079,my+.197),.007,6)
    }
  }
  if(!(m.detailed&&!rear)){
    wipe(-.671,sill(-.671)-.057,.291,.759)
    if(['H','I','A','S'].includes(c))wipe(.574,sill(.574)-.051,-.179,.611)
  }
  // Polished lens cups and individual emitters, modeled separately per series.
  const beam=rear?0xf61b16:c==='S'?0xffe3a9:0xf2faff
  const roundLamp=(x:number,y:number,r:number,on=true,depth=.055)=>{
    const p=(d:number)=>S(d)(x,y)
    const n=m.detailed?20:12
    m.rod(rubber,0x121a20,p(depth-.045),p(depth-.02),r*1.24,n)
    m.rod(chrome,0xd8d7cf,p(depth-.023),p(depth-.005),r*1.06,n,r)
    m.rod(trim,0x444c4f,p(depth-.006),p(depth+.001),r*.89,n)
    m.rod(on?led:gel,on?beam:0x7e191a,p(depth+.002),p(depth+.011),r*.761,n,r*.683)
    if(on&&m.detailed) {
      for(let i=-1;i<=1;i++)m.rod(light,beam,S(depth+.013)(x-r*.477,y+i*r*.28),S(depth+.013)(x+r*.477,y+i*r*.28),.004,5)
    }
  }
  for(const d of sides) {
    const x=d*h
    if(c==='G'){
      m.round(rubber,0x24252a,S(.026),.083*d,g.eave+.138,.202,.208,.084)
      if(!rear)roundLamp(.084*d,g.eave+.138,.071,true,.085)
      roundLamp(.789*x,b+.175,.051,rear,.073)
    }else if(c==='M'){
      m.round(chrome,0xe0e1dc,S(.034),x*.713,b+.417,.313,.24,.116)
      m.round(rubber,0x1a171c,S(.043),x*.713,b+.417,.285,.217,.093)
      roundLamp(.69*x,b+.398,.071)
      roundLamp(.757*x,b+.449,.038)
    }else if(c==='H'){
      m.round(rubber,0x21282a,S(.037),x*.754,b+.445,.404,.242,.028)
      for(let j=0;j<5;j++)roundLamp(x*.754+d*(j-2)*.048,b+.504,.022,true,.061)
      m.sheet(alloy,0xb9c3cc,S(.052),x*.898,b+.31,x*.602,b+.422)
    }else if(c==='T'||c==='C'||c==='L2'){
      const y=b+(c==='T'?.372:.428)
      m.round(chrome,0xbcbeb8,S(.028),x*.748,y,.376,.193,.086)
      m.round(rubber,0x19232a,S(.038),x*.748,y,.352,.17,.078)
      roundLamp(x*.687,y,c==='T'?.076:.055)
    }else if('YF'.includes(c)){
      const y=b+.485
      m.round(rubber,0x141f23,S(.037),x*.759,y,.354,.296,.142)
      roundLamp(x*.709,y-.039,.057)
      roundLamp(x*.808,y+.038,.073)
    }else if(c==='Z'){
      m.fill(rubber,0x13181c,S(.032),[[x*.599,b+.277],[x*.838,b+.332],[x*.881,b+.488],[x*.644,b+.425]])
      for(let j=0;j<4;j++)roundLamp(x*(.707+.037*j),b+.372+.009*j,.023,true,.064)
    }else if(c==='N'){
      m.round(rubber,0x171e24,S(.028),x*.745,b+.326,.458,.191,.029)
      roundLamp(x*.677,b+.322,.064)
    }else if(c==='A'){
      const trapezoid=(k:number):[number,number][]=>[[x*(.763+k),b+.041+k],[x*(.855-k),b+.075+k],[x*(.92-k),b+.463-k],[x*(.843+k),b+.437-k]]
      m.fill(rubber,0x171d20,S(.032),trapezoid(0))
      m.fill(led,beam,S(.041),trapezoid(.019))
    }else if(c==='I'){
      m.round(rubber,0x060b10,S(.021),x*.77,displayY,.279,.255,.026)
      for(const u of sides)for(const v of sides)roundLamp(x*.77+u*.051,displayY+v*.05,.038,true,.046)
    }else if(c==='S'){
      roundLamp(.105*d,displayY,.077)
      m.fill(rubber,0x1b2729,S(.031),[[x*.487,b+.131],[x*.939,b+.131],[x*.939,b+.226],[x*.591,b+.226]])
    }
  }
}

export interface CabWiperRig {
  root: Group
  setSweep: (angle: number) => void
}

/** Real 3D articulated pantograph wiper mounted directly outside the lead cab windshield. */
export function buildCabWiper(f: TrainSpec, g: CarSpace, coatings: Coatings): CabWiperRig {
  const { code: c, floor: b } = f
  const style = styles[c] ?? oval
  const h = g.half, w = h * style.width, front = -f.length / 2 + .135
  const sign = drivingSide(f)
  const faceZ = (x: number, y: number) => {
    const n = Math.abs(x) / h
    const corner = clamp((n - .70) / .30)
    const curve = style.curve * (.29 * n * n + .23 * n ** 6 + .48 * (1 - Math.sqrt(1 - .999 * corner * corner)))
    const rake = style.rake * ((y - b) / 2) ** 2
    return front + curve + rake
  }
  const px = -.671
  const q = Math.abs(px / w)
  const sillY =
    c === 'G' ? b + .717
    : c === 'M' ? b + .768 + .115 * q * q + .214 * q ** 6
    : c === 'H' ? b + .856 + .034 * q * q
    : c === 'T' ? b + .747 + .293 * clamp((q - .61) / .399)
    : (c === 'Y' || c === 'Z' || c === 'F' || c === 'L2') ? b + .909 + .041 * q * q + .044 * q ** 6
    : b + .773
  const py = sillY - .057
  const pz = faceZ(px, py) - .050

  // Estimate windshield rake pitch so the wiper sweeps parallel to the glass
  const pzTop = faceZ(px, py + .65) - .050
  const rakePitch = Math.atan2(pzTop - pz, .65)

  const root = new Group()
  root.name = 'cab-wiper-3d'
  root.position.set(sign * px, py, pz)
  root.rotation.x = rakePitch

  // Stationary pivot hub & chrome nut on the windshield sill
  const hubMesh = new CoachMesh(true)
  hubMesh.rod(trim, 0x161b20, [0, 0, .034], [0, 0, -.016], .034, 12)
  hubMesh.rod(chrome, 0xbcc4ca, [0, 0, -.014], [0, 0, -.026], .017, 10)
  root.add(hubMesh.build(coatings, 'wiper-hub'))

  // Articulated twin pantograph arm group rotating around Z
  const armGroup = new Group()
  const jx = sign * .245
  const jy = .445
  const armMesh = new CoachMesh(true)
  // Primary sculpted matte-black arm
  armMesh.tube(trim, 0x14191e, [[0, 0, -.014], [sign * .045, .062, -.022], [jx, jy, -.016]], .0145, 8)
  // Secondary parallel pantograph guide rod
  armMesh.tube(trim, 0x3b4248, [[sign * .054, -.004, -.016], [sign * .088, .058, -.023], [jx + sign * .026, jy - .008, -.017]], .0075, 6)
  // Articulated elbow hinge housing & metallic pivot bolt
  armMesh.rod(trim, 0x181e24, [jx, jy, .004], [jx, jy, -.032], .024, 12)
  armMesh.rod(chrome, 0xa8b2ba, [jx, jy, -.028], [jx, jy, -.038], .012, 10)
  armGroup.add(armMesh.build(coatings, 'wiper-arm'))
  root.add(armGroup)

  // Counter-rotating wiper rubber blade + metallic spine + 4 pressure clips
  const bladeGroup = new Group()
  bladeGroup.position.set(jx, jy, -.006)
  const bladeMesh = new CoachMesh(true)
  const halfLen = .39
  // Matte rubber lip sweeping against the glass
  bladeMesh.tube(rubber, 0x0d1115, [[0, -halfLen, .006], [0, 0, .004], [0, halfLen, .006]], .013, 6)
  // Metallic backing spine
  bladeMesh.tube(trim, 0x454d55, [[0, -halfLen * .94, -.009], [0, 0, -.012], [0, halfLen * .94, -.009]], .0065, 6)
  // Secondary pressure bridge bar & 4 claw clips
  bladeMesh.rod(trim, 0x1d2329, [0, -halfLen * .48, -.018], [0, halfLen * .48, -.018], .0085, 6)
  for (const frac of [-.78, -.32, .32, .78]) {
    const cy = halfLen * frac
    bladeMesh.rod(trim, 0x262d34, [0, cy, .005], [0, cy, -.018], .008, 6)
  }
  bladeGroup.add(bladeMesh.build(coatings, 'wiper-blade'))
  armGroup.add(bladeGroup)

  const setSweep = (angle: number) => {
    // Rotate arm smoothly across windshield; counter-rotate blade to keep it aligned
    const sweep = -sign * angle
    armGroup.rotation.z = sweep
    bladeGroup.rotation.z = -sweep * 0.64
  }
  // Rest at natural parked angle
  setSweep(-0.18)

  return { root, setSweep }
}
