import type { TrainSpec } from './fleet'
import { CoachMesh, alloy, chrome, enamel, flatAt, paint, rubber, sideAt, sides, tint, trim, type Finish, type V } from './geometry'
import type {CarSpace} from './shell'
const frame=0x3d4446
const dark=0x1d2225
const steel=0x62696b
const light=0xb0b8b9

function couplerDetail(m:CoachMesh,f:TrainSpec,x:number,y:number,z:number){
  const front=flatAt(z)
  m.ring(alloy,0x9e9c93,front,x,y,.317,.236,.023,.025,flatAt(z-.008))
  m.ring(trim,0x45494a,flatAt(z-.009),x,y,.265,.187,.016,.009)
  for(const d of sides){
    for(const k of sides){
      m.rod(trim,0x171d1f,[x+d*.131,y+k*.085,z-.009],[x+d*.131,y+k*.085,z-.016],.0145,10)
      m.rod(alloy,0x90908b,[x+d*.131,y+k*.085,z-.016],[x+d*.131,y+k*.085,z-.02],.008,6)
    }
    const px=x+d*.251
    m.housing(trim,0x64696a,[px,y-.029,z+.188],[.077,.202,.126],.016)
    m.rod(trim,0x7c7c7a,[px,y-.03,z+.112],[px,y-.03,z+.096],.035,9)
    m.rod(alloy,0xa5a5a3,[px,y-.03,z+.098],[px,y-.03,z+.086],.019,6)
    m.rod(trim,0x6c797a,[x,y-.183,z+.149],[px,y-.183,z+.149],.024,8)
    const q=(a:number,b:number,c:number):V=>[d*a+x,y+b,z+c]
    // Compressed-air pipes, gladhands and the restrained jumper cables.
    m.tube(rubber,0x222624,[q(.292,.086,.366),q(.319,-.043,.31),q(.374,-.161,.29),q(.459,-.208,.28),
      q(.556,-.213,.29),q(.623,-.172,.306),q(.651,-.06,.318),q(.66,.083,.26)],.017,7)
    m.rod(trim,0x86817b,q(.669,.037,.261),q(.666,-.033,.295),.033,8)
    m.rod(alloy,0x585d5e,q(.429,.087,.277),q(.436,-.131,.266),.025,7)
    m.rod(enamel,d>0?0x9e3321:0x837b58,q(.427,.037,.268),q(.532,.013,.292),.012,8)
    const a=d*.775
    m.housing(alloy,0x5c6569,[a,y-.041,z+.208],[.223,.176,.117],.011)
    m.round(trim,0x292d2e,flatAt(z+.141),a,y-.039,.173,.119,.012)
    for(let i=0;i<3;i++)m.box(alloy,0x6f797b,[a,y-.067+i*.03,z+.13],[.151,.009,.011])
    for(const k of sides)for(const t of sides)m.rod(alloy,0x8c8c82,[a+k*.096,y-.045+t*.06,z+.141],[a+k*.096,y-.045+t*.06,z+.131],.007,6)
    m.box(trim,0x454d4a,[d*.551,y+.118,z+.284],[.493,.044,.047])
  }
  m.rod(alloy,0x98927f,[x+.011,y,z-.141],[x+.018,y,z-.159],.042,10,.039)
  m.rod(rubber,0x15181a,[x+.018,y,z-.159],[x+.019,y,z-.16],.026,10)
  m.housing(trim,0x686f70,[x,y-.182,z+.053],[.298,.094,.081],.013)
  m.housing(alloy,light,[x,y-.185,z+.009],[.261,.068,.022],.009)
  for(let i=0;i<9;i++)m.box(trim,0x333b3e,[x-.11+i*.0275,y-.185,z-.003],[.011,.035,.006])
  if(f.code==='G'||f.code==='M') {
    for(const d of sides){
      m.box(trim,0x494e4d,[d*1.083,y-.041,z+.497],[.168,.19,.313])
      m.housing(alloy,0x9a9c98,[d*1.083,y-.078,z+.32],[.183,.132,.057],.009)
      m.ring(trim,0x515151,flatAt(z+.287),d*1.083,y-.078,.152,.112,.009,.007)
      for(const k of sides)for(const t of sides)m.rod(trim,0x363939,[d*1.083+k*.065,y-.078+t*.042,z+.29],[d*1.083+k*.065,y-.078+t*.042,z+.283],.008,6)
    }
  }
}

function bogie(m:CoachMesh,f:TrainSpec,z:number){
  const r=f.code==='E'?.305:.402,width=f.gauge/2+.031
  const spacing=f.code==='E'?.953:1.052, y=f.floor-.326
  const n=m.detailed?22:10
  m.box(trim,frame,[0,y-.06,z],[1.701,.147,.388])
  for(const end of sides) {
    const zz=z+spacing*end
    m.rod(trim,frame,[-width-.12,r,zz],[width+.12,r,zz],.101,8)
    for(const d of sides){
      const x=d*width
      const p=(offset:number):V=>[x+d*offset,r,zz]
      m.rod(trim,0x353a3c,p(-.072),p(.07),r,n)
      m.rod(chrome,steel,p(-.047),p(.076),r+.002,n,r+.002,false)
      m.rod(trim,steel,p(-.078),p(-.048),r+.017,n,r+.006,false)
      m.rod(rubber,0x252728,p(.069),p(.084),r*.778,n)
      m.rod(trim,frame,p(.077),p(.198),r*.433,10)
      m.box(enamel,0x4c5051,[x+d*.167,r,zz],[.196,.204,.349])
      m.rod(trim,steel,p(.225),p(.278),.115,9)
      if(m.detailed){
        for(let i=0;i<6;i++){
          const a=i*Math.PI/3
          m.rod(alloy,0x939a9a,[x+d*.28,r+.074*Math.cos(a),zz+.074*Math.sin(a)],[x+d*.293,r+.074*Math.cos(a),zz+.074*Math.sin(a)],.011,6)
        }
        const near=zz-end*.239
        m.box(trim,0x30393c,[x+d*.155,r+.077,near],[.162,.196,.131])
        m.tube(trim,0x515659,[[x+d*.281,r,zz],[x+d*.289,r-.11,zz-end*.048],[x+d*.298,r-.137,near],[x+d*.281,r+.014,near-end*.14]],.012,5)
      }
    }
  }
  for(const d of sides){
    const x=d*(width+.157)
    m.box(enamel,frame,[x,y-.092,z],[.173,.152,2*spacing+.427])
    m.rod(rubber,0x181a1b,[x,y-.063,z],[x,y+.103,z],.242,11)
    if(m.detailed) {
      for(let j=0;j<4;j++)m.rod(trim,steel,[x,y-.117+j*.051,z],[x,y-.098+j*.051,z],.249,11,.249,false)
      m.rod(trim,0x474847,[x+d*.127,y-.22,z-.623],[x+d*.127,y-.215,z+.617],.042,7)
      m.rod(trim,0x999c99,[x+d*.149,y-.21,z-.142],[x+d*.148,y-.205,z+.217],.059,7)
    }
    if(f.wire===0){
      m.box(trim,0x51595d,[d*(width+.248),r-.06,z],[.328,.193,.446])
      m.box(chrome,0xb1aea1,[d*(width+.447),r-.166,z],[.144,.036,.523])
    }
  }
}
/** Low-floor 12-600: two independent cheek mouldings and an exposed,
 * unpainted drawhead. The nose tip and rail clearances retain their envelope. */
function oedoGear(m:CoachMesh,f:TrainSpec,g:CarSpace){
  const z=-f.length/2,base=f.floor-.225,y=base-.066
  const lip:Finish=[.27,.14,.72,1]
  const lacquer:Finish=[.24,.12,.55,1]
  const casting:Finish=[.35,.46,.72,2]
  const machined:Finish=[.29,.43,.89,2]
  const grey=0xaaa99e,bright=0xe6e3d7
  const width=g.half-.026
  const metal=flatAt(z-.15)
  // The recessed transom is behind the painted pieces and does not bridge
  // their lower edges. Keep the central underside open to the track.
  m.box(trim,0x23272a,[0,base-.043,z+.458],[2.16,.184,.323])
  m.box(rubber,0x17181b,[0,base-.078,z+.302],[.84,.146,.183])
  for(const d of sides){
    // Cross sections along the curved front, folded over the top shelf and
    // closed on the inner edge. The inboard cut is visibly raked in front view.
    const row=(height:number,inboard:number,sweep:number,shrink:number):V[]=>[
      [d*inboard,height,z+sweep+.022],
      [d*(inboard+.019),height,z+sweep+.003],
      [d*.721,height,z+sweep+.025],
      [d*(.965-shrink*.5),height,z+sweep+.061],
      [d*(1.062-shrink),height,z+sweep+.106],
      [d*(1.152-shrink),height,z+sweep+.184],
      [d*(1.194-shrink),height,z+sweep+.289],
      [d*(width-shrink),height,z+sweep+.476]
    ]
    const shelf=row(base-.06,.512,.145,.012)
    const top=row(base-.059,.495,.038,0)
    const bevel=row(base-.08,.474,.018,0)
    const foot=row(.202,.401,.072,.043)
    const bottom=row(.177,.419,.086,.049)
    const bottomBack=row(.177,.448,.232,.06)
    m.loft(lip,0xe95591,shelf,top)
    m.loft(lip,0xf769a2,top,bevel)
    m.loft(lacquer,0xd13976,bevel,foot)
    m.loft(lacquer,0xa6255b,foot,bottom)
    m.loft(paint,0x67203f,bottom,bottomBack)
    m.loft(trim,0x372336,bottomBack,shelf)
    const edges=[shelf,top,bevel,foot,bottom,bottomBack]
    for(const index of [0,7]){
      const outer=edges.map(s=>s[index])
      for(let k=1;k<outer.length-1;k++)m.quad(lacquer,0x8a2147,outer[0],outer[k],outer[k+1],outer[k+1])
    }
    // Thin black expansion joint below the cab's body-colour chin.
    const gasket=row(base-.046,.463,.139,.011)
    m.loft(rubber,0x141517,gasket,gasket.map(([x,,depth])=>[x,base+.006,depth-.002]))
    m.rod(casting,0x938f82,[d*.168,y-.088,z+.086],[d*.428,y-.046,z+.226],.022,8)
    m.rod(trim,0x393b3a,[d*.363,y+.018,z+.223],[d*.403,y+.096,z+.296],.026,8)
  }
  // Rectangular cast shell, open mouth and a bright tapered locking horn.
  m.housing(casting,grey,[0,y,z+.085],[.348,.234,.459],.022)
  m.housing(machined,0xd5d2c6,[0,y+.107,z+.061],[.379,.041,.393],.015,'y')
  m.box(rubber,0x1b1e20,[0,y,z-.142],[.281,.174,.017])
  m.ring(machined,bright,metal,0,y,.349,.242,.024,.027,flatAt(z-.159),.017,6)
  m.ring(trim,0x535454,flatAt(z-.16),0,y,.291,.185,.014,.009)
  m.rod(casting,0xb6b3a6,[.041,y,z-.14],[.038,y,z-.196],.091,16,.081)
  m.rod(machined,bright,[.038,y,z-.196],[-.014,y-.011,z-.303],.081,18,.043)
  m.rod(casting,0xafa99d,[-.014,y-.011,z-.303],[-.014,y-.011,z-.31],.043,16,.037)
  m.rod(rubber,dark,[-.014,y-.011,z-.309],[-.014,y-.011,z-.31],.022,12)
  m.housing(trim,0x3a3a38,[0,y-.134,z+.027],[.291,.099,.33],.013)
  m.housing(casting,0xb2afa6,[0,y-.211,z+.013],[.478,.147,.327],.014)
  m.ring(machined,0xd9d6ce,flatAt(z-.154),0,y-.211,.471,.145,.009,.013)
  m.round(casting,0x9e9c94,flatAt(z-.152),0,y-.211,.44,.114,.007)
  if(!m.detailed)return
  for(const d of sides){
    m.rod(machined,0xd3cdc1,[d*.204,y-.139,z-.113],[d*.204,y-.102,z-.113],.021,8)
    m.rod(trim,0x454545,[d*.204,y-.101,z-.113],[d*.204,y-.093,z-.113],.011,6)
    m.box(casting,0xc4c2b8,[d*.123,y+.135,z+.059],[.024,.018,.38])
    for(const t of sides){
      m.rod(trim,0x64625b,[d*.147,y+t*.095,z-.156],[d*.147,y+t*.095,z-.166],.011,7)
      m.rod(trim,0x51514e,[d*.202,y-.211+t*.048,z-.147],[d*.202,y-.211+t*.048,z-.16],.008,6)
    }
  }
  m.rod(trim,0x323633,[.032,y+.069,z-.206],[.018,y+.051,z-.274],.011,7)
  m.rod(trim,0x323633,[-.038,y-.028,z-.23],[-.051,y-.015,z-.265],.013,7)
  for(let i=0;i<6;i++){
    const x=-.147+i*.06
    m.box(casting,0x8b8981,[x,y-.212,z-.154],[.041,.035,.005])
  }
}
function endGear(m:CoachMesh,f:TrainSpec,g:CarSpace){
  if(f.code==='E'){oedoGear(m,f,g);return}
  const base=f.floor-.225,front=-f.length/2,y=base-.107
  m.box(trim,dark,[0,y+.013,front+.321],[1.574,.26,.521])
  if(!'GME'.includes(f.code))m.box(rubber,0x090e13,[0,y-.186,front+.528],[1.841,.59,.128])
  m.box(trim,frame,[0,y,front+.066],[.417,.302,.241])
  m.box(trim,0x777d7c,[0,y,front-.025],[.332,.265,.231])
  const near=front-.15
  if(m.detailed)couplerDetail(m,f,0,y,near)
  m.ring(alloy,0x9f9e96,flatAt(near),0,y,.334,.255,.029,.037)
  m.round(rubber,0x161719,flatAt(near+.005),0,y,.279,.196,.019)
  m.rod(trim,0x888780,[-.062,y,near],[.018,y,near-.149],.077,8,.041)
  m.box(chrome,steel,[.086,y-.033,near-.028],[.085,.086,.089])
  m.box(trim,0x6a7175,[0,y-.196,front-.037],[.331,.099,.157])
  const width=g.half-.044
  for(const d of sides){
    for(const k of sides)m.rod(trim,dark,[.13*d,y+k*.087,near],[.13*d,y+k*.087,near-.013],.018,6)
    m.box(trim,steel,[d*.455,y+.036,front+.23],[.14,.188,.12])
    m.tube(trim,0x555e5e,[[d*.423,y+.112,front+.232],[d*.435,y-.133,front+.198],[d*.404,y-.166,front+.187],[d*.344,y-.17,front+.184]],.021,7)
    m.box(enamel,0x848b87,[d*.791,y-.023,front+.209],[.219,.197,.164])
    if(f.code==='G'||f.code==='M'){
      m.box(trim,frame,[d*(width-.168),base-.147,front+.397],[.241,.226,.212])
      m.box(enamel,0x737c81,[d*(width-.168),base-.185,front+.304],[.186,.13,.064])
      if(f.code==='M'){
        m.box(paint,f.body,[d*.788,base-.047,front+.237],[.896,.096,.167])
        m.box(trim,0x1b2221,[d*.781,base+.028,front+.127],[.931,.019,.016])
      }
      continue
    }
    // Plow/skirt is open at the coupler and follows the front corner taper.
    const bottom=f.code==='E'?.206:.185
    const top=base-.051
    const shape:V[]=[
      [d*.575,top,front+.184],[d*(width-.125),top,front+.272],[d*width,top,front+.451],[d*(width-.011),top,front+.988]
    ]
    const end:V[]=[
      [d*.407,bottom+.145,front+.281],[d*(width-.219),bottom+.139,front+.352],
      [d*(width-.051),bottom+.157,front+.55],[d*(width-.028),bottom+.194,front+.988]
    ]
    const lower:V[]=end.map(([x,_,z])=>[x,bottom,z+.01])
    const color=f.code==='E'?f.band:f.code==='C'?0x797e81:0xb0b9bd
    m.loft(f.code==='E'?paint:alloy,color,shape,end)
    m.loft(f.code==='E'?paint:alloy,tint(color,.904),end,lower)
    m.loft(trim,0x373f42,lower,lower.map(([x,y,z])=>[x,y-.029,z+.005]))
    m.quad(alloy,color,end[0],[0,bottom+.145,front+.281],[0,bottom,front+.291],lower[0])
    m.box(trim,0x41494e,[d*.689,top-.141,front+.229],[.014,.226,.013])
    if(m.detailed) {
      // Access covers on the sheet-metal skirt follow the taper of each side.
      const cover=(u:number,v:number):V=>[
        d*(.871+u+.136*v),bottom+.331+v,front+.260+u*.118-v*.245
      ]
      m.ring(trim,0x484f54,cover,0,0,.188,.195,.008,.006)
      for(const a of sides)for(const b of sides){
        const p=cover(.073*a,.077*b)
        m.rod(trim,0x3c4345,p,[p[0],p[1],p[2]-.009],.0065,7)
      }
      m.ring(trim,0x3b4447,sideAt(d*(width-.03)),front+.747,top-.208,.211,.229,.014,.011)
    }
  }
}
function connector(m:CoachMesh,f:TrainSpec,z:number,sign:number){
  const b=f.floor,y=b+.96,zc=z+sign*.13
  // Hollow gangway bellows (left, right, top, bottom) meeting seamlessly at car boundary (z + 0.24 m)
  const openW=.84, wallW=.24, outerW=openW+wallW*2
  for(const s of sides){
    m.box(rubber,0x202528,[s*(openW/2+wallW/2),y,zc],[wallW,2.04,.26])
    for(let i=0;i<5;i++)m.box(trim,0x353b3e,[s*(openW/2+wallW/2+.005),y,z+sign*(.025+i*.048)],[wallW+.01,2.087,.021])
  }
  // Top roof bellows and bottom walkway plate
  m.box(rubber,0x202528,[0,b+1.94,zc],[outerW,.16,.26])
  m.box(rubber,0x2a2f33,[0,b-.02,zc],[outerW,.08,.26])
  for(let i=0;i<5;i++)m.box(trim,0x353b3e,[0,b+1.96,z+sign*(.025+i*.048)],[outerW+.018,.14,.021])
  m.box(trim,frame,[0,b-.211,z+sign*.14],[.333,.242,.28])
  for(const d of sides)m.box(rubber,0x1b2225,[d*(f.width/2-.067),b+.733,z+sign*.10],[.069,1.841,.20])
}
export function equipment(m:CoachMesh,f:TrainSpec,g:CarSpace,cab:boolean){
  const b=f.floor,L=f.length
  m.box(trim,frame,[0,b-.198,(g.front+g.back)/2],[f.width-.106,.182,g.back-g.front])
  if(m.distant){
    m.box(trim,0x40474b,[0,b-.411,0],[f.width-.419,.372,L-7.5])
    const radius=f.code==='E'?.305:.398
    for(const d of sides){
      const center=d*(L/2-2.87)
      m.box(trim,0x383c40,[0,b-.386,center],[1.83,.277,2.847])
      for(const v of sides)for(const s of sides){
        const x=s*(f.gauge/2+.023),z=center+v*.998
        m.rod(trim,0x272a2b,[x-.078,radius,z],[x+.078,radius,z],radius,8)
      }
    }
    m.box(rubber,dark,[0,b+.876,g.back+.18],[1.408,2.196,.44])
    if(cab)endGear(m,f,g)
    if(f.wire&&f.code!=='E')m.box(trim,steel,[0,f.height+.111,0],[1.492,.337,5.432])
    return
  }
  for(const d of sides) {
    bogie(m,f,(L/2-(L<18?2.627:3.036))*d)
    m.box(trim,dark,[(g.half-.16)*d,b-.221,0],[.19,.143,L-.671])
  }
  const packs=L<18?4:5
  for(let j=0;j<packs;j++){
    const z=(j-(packs-1)/2)*1.62
    for(const d of sides) {
      const x=d*(g.half-.463),hh=f.code==='E'?.263:.409
      const color=[0x74797c,0x454c52,0x989b98,0x666e71][(j+(d>0?0:2))%4]
      m.box(enamel,color,[x,b-.255-hh/2,z],[.668,hh,1.495])
      const outside=d*(g.half-.119)
      m.box(trim,tint(color,.826),[outside,b-.244-hh/2,z],[.032,hh*.809,1.392])
      if(!m.detailed)continue
      if(j%2===0) {
        for(let k=0;k<17;k++)m.box(trim,0x22292e,[outside+d*.023,b-.251-hh/2,z-.429+k*.055],[.023,hh*.56,.021])
      }else {
        m.box(trim,0x282e30,[outside+d*.024,b-.223-hh/2,z+.281],[.019,.042,.165])
        for(const e of sides)m.box(alloy,0xa1a9a9,[outside+d*.019,b-.205-hh/2,z+e*.571],[.029,.082,.074])
      }
    }
  }
  connector(m,f,g.back,1)
  if(cab)endGear(m,f,g)
  else connector(m,f,g.front,-1)
  if(f.wire) {
    const low=f.code==='E',y=f.height
    for(const d of sides){
      const z=d*2.412
      const h=low?.091:.324
      m.box(trim,0x828687,[0,y+h/2-.031,z],[1.561,h,3.261])
      for(const s of sides)m.box(trim,frame,[s*.781,y+h/2-.027,z],[.021,h*.611,2.813])
      for(let j=0;j<2;j++){
        const a=z+(j-.5)*1.36
        m.rod(rubber,dark,[0,y+h-.022,a],[0,y+h-.006,a],.55,15)
        if(m.detailed)for(let k=-6;k<=6;k++)m.box(trim,0x858a8b,[k*.083,y+h+.002,a],[.026,.016,1.07])
      }
    }
    if(cab){
      m.rod(alloy,0x909493,[0,y-.036,g.front+.735],[0,y+.16,g.front+.735],.05,9)
      m.box(trim,0x737b7c,[0,y+.173,g.front+.735],[.099,.06,.198])
    }
    // Roof high-voltage busbar (고압 모선) & ceramic standoff insulators along the car
    const busX=.88,busY=y+.095
    m.rod(rubber,0x25282c,[busX,busY,g.front+.65],[busX,busY,g.back-.35],.019,7)
    for(let bz=g.front+1.8;bz<g.back-.8;bz+=2.6){
      m.rod(enamel,0xe6e2d8,[busX,y-.01,bz],[busX,busY-.015,bz],.036,8)
      m.box(trim,steel,[busX,busY,.04+bz-.04],[.052,.038,.058])
    }
  }
}
/** Single-arm current collector (싱글암 팬터그래프) with ceramic insulators & HV lead. */
export function pantograph(m:CoachMesh,f:TrainSpec) {
  const y=f.height,z=-(f.length/2-2.63),top=f.wire,midY=y+(top-y)*.52
  for(const d of sides) {
    // Ribbed porcelain support insulators (애자)
    for(const a of sides){
      m.rod(enamel,0xe8e3d7,[d*.42,y-.032,z+a*.65],[d*.42,y+.15,z+a*.65],.068,8)
      for(let r=0;r<3;r++)m.rod(enamel,0xdad4c6,[d*.42,y+.02+r*.045,z+a*.65],[d*.42,y+.036+r*.045,z+a*.65],.082,8)
    }
    m.box(trim,steel,[d*.42,y+.168,z],[.072,.072,1.68])
    // Lower arm + balance rod + upper arm
    m.rod(trim,frame,[d*.22,y+.20,z+.48],[d*.22,midY,z-.88],.034,8)
    m.rod(alloy,0x9ea5a8,[d*.16,y+.24,z+.40],[d*.16,midY-.04,z-.78],.015,6)
    m.rod(trim,steel,[d*.22,midY,z-.88],[d*.26,top-.13,z+.19],.024,8)
    // Collector pan strips (집전판) contacting the overhead wire at f.wire
    m.box(trim,0x484342,[0,top-.022,z+.19+d*.14],[1.56,.046,.068])
    m.box(chrome,0x9e8c72,[0,top-.002,z+.19+d*.14],[1.24,.014,.044])
    for(const k of sides)m.rod(trim,frame,[k*.77,top-.024,z+.19+d*.14],[k*.95,top-.132,z+.19+d*.14],.020,7)
  }
  // Knuckle joint, collector suspension head, pneumatic cylinder, and HV jumper to busbar
  m.rod(trim,steel,[-.26,midY,z-.88],[.26,midY,z-.88],.032,8)
  m.box(alloy,steel,[0,top-.088,z+.18],[.78,.072,.38])
  m.rod(trim,frame,[-.45,y+.205,z+.48],[.45,y+.205,z+.48],.05,8)
  m.rod(alloy,0x7d8488,[0,y+.21,z+.12],[0,y+.25,z+.64],.058,8)
  m.tube(rubber,0x25282c,[[.42,y+.17,z+.62],[.64,y+.20,z+.62],[.88,y+.095,z+.78]],.020,7)
}
