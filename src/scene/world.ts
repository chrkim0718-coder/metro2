import * as T from 'three'
import {type Course} from '../course.ts'
import type {CameraType} from '../game.ts'
import {clamp, mix, smoothstep, type Network, type Vehicle} from '../lines.ts'
import type {Simulation} from '../simulation.ts'
import {makeTrain,preloadTrainAds,type Train} from '../train/index.ts'
import {prefs} from '../ui.ts'
import {tr} from '../i18n.ts'
import {Surfaces,lightingMode,type LightMode} from './materials.ts'
import {PI,type Batch} from './geometry.ts'
import {gapAt,isTube,oppositeSign,trackSection} from './way.ts'
import {Station} from './station.ts'
import {exterior} from './exterior.ts'
import {Film} from './post.ts'
import {ResolutionPolicy} from './adaptive.ts'
import {Skyline} from './cityscape.ts'
import {Traffic} from './traffic.ts'
import {Rivers} from './rivers.ts'
import {SkyAtmosphere} from './atmosphere.ts'
import {PrecipitationOverlay} from './precipitation.ts'
import {applyWeatherToEnv,createEnvParams,evaluateTimeOfDay,lightModeFromParams,resolveTimeValue} from './timeofday.ts'
import {PassengerManager} from '../passengers/PassengerManager.ts'
import {CabinNpcManager,type NpcSpec,type QuestProgressStore} from '../npcs.ts'
import {
  canUseDoors,
  createAlightState,
  findNearbyCabinDoor,
  findNearbyPlatformDoor,
  platformBounds,
  stepPlatformWalk,
  type PlatformWalkState,
} from './platform-walk.ts'

const worldUp=new T.Vector3(0,1,0)
const len=60
const viewSettings={passenger:65,cab:68,window:61,exterior:53,front:67}
const dark=new T.Color(0x060910),inside=new T.Color(0x101a23)
const flashColor=new T.Color(0xdbe8ff)
export class RailWorld {
  renderer:T.WebGLRenderer
  film:Film
  scene=new T.Scene()
  camera=new T.PerspectiveCamera(65,16/9,.035,5500)
  train!:Train
  net:Network
  mode:CameraType
  sim:Simulation
  kit=new Surfaces()
  course:Course
  private stations=new Map<number,Station>()
  private track=new Map<number,Batch>()
  private core=-999
  private city:Skyline
  private rivers:Rivers
  private atmosphere:SkyAtmosphere
  private precipitation:PrecipitationOverlay
  private baseEnv=createEnvParams()
  private curEnv=createEnvParams()
  private lastFrameTime=0
  traffic?:Traffic
  passengers?:PassengerManager
  npcs?:CabinNpcManager
  progress?:QuestProgressStore
  private snapshot?:{vehicles:Vehicle[],now:number}
  car=0
  sitting=false
  private aimSide=1
  platformWalk:PlatformWalkState|null=null
  nextTrainWait=0
  private doorCooldown=0
  onPlatformChange?:(kind:'alight'|'board'|'enter-cab'|'enter-cabin',carIndex:number)=>void
  get onPlatform(){return this.platformWalk!==null}
  get riding(){return this.mode==='passenger'||this.mode==='window'}
  get canWalkInCab(){return this.mode==='cab'&&!this.platformWalk&&this.sim.mode==='ride'}
  get listenerCar(){return this.riding?this.car:0}
  private ambient=new T.HemisphereLight(0xe1edff,0x887568,1.1)
  private direct=new T.DirectionalLight(0xfff2d8,1.39)
  private lamp=new T.SpotLight(0xfff4dd,240,147,.38,.64,1.23)
  private fill=new T.SpotLight(0xe5ebff,78,46,.76,.86,1.48)
  private dots=[0,1,2,3].map(()=>new T.PointLight(0xffedce,10,12,1.75))
  private bounce=new T.PointLight(0xd4edff,6,9,1.96)
  private fog=new T.FogExp2(0x070c12,.012)
  private pmrem?:T.PMREMGenerator
  private env?:T.WebGLCubeRenderTarget
  private localEnv?:T.WebGLCubeRenderTarget
  private reflectionAt=-1
  private shadowPlane=new T.PlaneGeometry()
  private contacts:T.Mesh[]=[]
  private day:LightMode='day'
  private eyeAdapt=1
  private curOutside=1
  private rot={x:0,y:0}
  private fov=0
  private eyeDistance=0
  private portals:{at:number;out:number}[]=[]
  private point=new T.Vector3()
  private focus=new T.Vector3()
  private resolution=new ResolutionPolicy()
  private closed=false
  private loaded=false
  private canvas:HTMLCanvasElement
  private offset=0
  private seat=0
  private signal=new AbortController()
  onDrag:()=>void=()=>{}
  constructor(canvas:HTMLCanvasElement,sim:Simulation,net:Network,mode:CameraType,feed?:{vehicles:Vehicle[],now:number}){
    this.canvas=canvas;this.snapshot=feed
    this.renderer=new T.WebGLRenderer({canvas,powerPreference:'high-performance',antialias:false,alpha:false,stencil:false})
    this.renderer.info.autoReset=false
    this.renderer.shadowMap.enabled=prefs.quality!=='low'
    this.renderer.shadowMap.type=T.PCFShadowMap
    this.renderer.toneMapping=T.NoToneMapping
    this.renderer.outputColorSpace=T.SRGBColorSpace
    this.film=new Film(this.renderer)
    this.sim=sim;this.course=sim.course;this.net=net;this.mode=mode
    for(const [i,[at,under]] of sim.course.track.zones.entries()){
      if(i&&sim.course.track.zones[i-1][1]!==under)this.portals.push({at,out:under?-1:1})
    }
    this.city=new Skyline(this.scene,this.kit,this.course)
    this.rivers=new Rivers(this.course,this.kit,this.scene)
    this.atmosphere=new SkyAtmosphere(this.scene)
    this.precipitation=new PrecipitationOverlay()
    this.precipitation.attachScene(this.scene)
    this.precipitation.setMode(prefs.weather)
    this.scene.fog=this.fog
    this.direct.castShadow=true
    this.direct.shadow.mapSize.set(2048,2048)
    Object.assign(this.direct.shadow.camera,{top:16,bottom:-16,left:-16,right:16,near:1,far:64})
    this.direct.shadow.camera.updateProjectionMatrix()
    this.direct.shadow.bias=-.00027;this.direct.shadow.normalBias=.014;this.direct.shadow.radius=4.2
    this.lamp.castShadow=true
    this.lamp.shadow.mapSize.set(1024,1024)
    this.lamp.shadow.bias=-.00026;this.lamp.shadow.normalBias=.021;this.lamp.shadow.radius=2.1
    this.scene.add(this.ambient,this.direct,this.direct.target,this.lamp,this.lamp.target,this.fill,this.fill.target,this.bounce,...this.dots)
    this.resize()
    this.attach()
  }
  async open(progress:(message:string)=>void){
    progress(tr('선로와 재질 불러오는 중','Loading track and materials'))
    const sim=this.sim
    const nearSurface=!this.course.tunnel(sim.position)||!this.course.tunnel(sim.position+900)||!this.course.tunnel(sim.position-900)
    await Promise.all([
      this.kit.load(v=>{if(!this.closed)progress(tr('조명과 재질 · ','Lighting and materials · ')+Math.round(v*100)+'%')},false),
      nearSurface?this.city.load():Promise.resolve(),this.rivers.load(),preloadTrainAds(),
      document.fonts.load('700 45px "Inter Variable"','1234567890 SEOUL SUBWAY'),
      document.fonts.load('600 30px "Barlow Condensed"','0123456789 Line 2')
    ])
    if(this.closed)return
    progress(tr('열차와 승강장 배치 중','Setting up trains and platforms'))
    this.pmrem=new T.PMREMGenerator(this.renderer)
    this.env=this.pmrem.fromEquirectangular(this.kit.stationEnv)
    this.scene.environment=this.env.texture
    this.buildTrain()
    this.passengers=new PassengerManager(this.course,this.scene,this.train)
    const loadPassengers=this.passengers.load()
    if(this.snapshot)this.traffic=new Traffic(this.scene,this.course,sim.position,this.snapshot.vehicles,this.snapshot.now)
    this.contacts=this.train.cars.map(()=>{
      const mesh=new T.Mesh(this.shadowPlane,this.kit.material('shadow'))
      mesh.scale.set(this.train.width*1.83,this.train.length*1.57,1)
      mesh.renderOrder=1
      this.scene.add(mesh)
      return mesh
    })
    await loadPassengers
    this.npcs=new CabinNpcManager(this.train,this.passengers.assetLibrary)
    this.switchTo(this.mode)
    this.updateSettings()
    if(this.film.colorSpace==='HDR'&&prefs.quality!=='low')this.film.blendProbe(this.env,this.env,.5)
    const buildings=this.city.prepare(this.day)
    this.advance()
    this.locate()
    this.lights(false)
    progress(tr('조명과 반사 효과 준비 중','Preparing lights and reflections'))
    try{
      await this.film.prepare(this.scene,this.camera)
    }finally{buildings?.dispose()}
    if(this.closed)return
    this.loaded=true
    this.render()
  }
  private buildTrain(){
    const sim=this.sim
    this.train=makeTrain(this.course.line.code,sim.destination,sim.plan.train?.number??'2014',this.course.line.stops,
      {calls:sim.calls.map(st=>st.stop),type:sim.plan.train?.type})
    this.train.setInteriorCar(this.listenerCar)
    this.scene.add(...this.train.cars)
    for(const car of this.train.cars)car.traverse(o=>{
      if(o instanceof T.Mesh){
        o.castShadow=!o.material.transparent
        o.receiveShadow=true
      }
    })
  }
  refreshLanguage(){
    this.train?.refreshLanguage()
    for(const station of this.stations.values())station.labels.refreshLanguage()
  }
  /** Printed textures and signs depend on the railway identity. Rebuild
   * only their owners, preserving the exact trip, opposite traffic, camera
   * pose, audio clock and interior selection, including while paused. */
  refreshIdentity(){
    if(!this.loaded||this.closed)return
    this.train.dispose()
    this.npcs?.dispose()
    this.buildTrain()
    this.npcs=new CabinNpcManager(this.train,this.passengers?.assetLibrary)
    this.traffic?.refreshIdentity()
    for(const s of this.stations.values())s.dispose()
    this.stations.clear()
    this.core=-999
    this.reflectionAt=-1
    this.render()
  }
  private attach(){
    const signal=this.signal.signal
    const c=this.canvas
    const pointers=new Map<number,[number,number]>()
    let previous=0
    c.addEventListener('pointerdown',e=>{
      c.setPointerCapture(e.pointerId);pointers.set(e.pointerId,[e.clientX,e.clientY]);previous=0
    },{signal})
    c.addEventListener('pointermove',e=>{
      const p=pointers.get(e.pointerId)
      if(!p)return
      const dx=e.clientX-p[0],dy=e.clientY-p[1]
      pointers.set(e.pointerId,[e.clientX,e.clientY])
      if(pointers.size===2){
        const [a,b]=[...pointers.values()]
        const dist=Math.hypot(a[0]-b[0],a[1]-b[1])
        if(previous)this.fov=clamp(this.fov-(dist-previous)*.22,-29,22)
        previous=dist
      }else{
        this.look(dx,dy)
      }
      this.onDrag()
    },{signal})
    for(const k of ['pointerup','pointercancel'] as const)c.addEventListener(k,e=>pointers.delete(e.pointerId),{signal})
    c.addEventListener('wheel',e=>{e.preventDefault();this.fov=clamp(this.fov+e.deltaY*.029,-29,22);this.onDrag()},{signal,passive:false})
    c.addEventListener('dblclick',()=>{this.reset();this.onDrag()},{signal})
  }
  look(dx:number,dy:number){
    if(this.platformWalk){
      this.platformWalk.yaw+=dx*.00435
      this.platformWalk.pitch=clamp(this.platformWalk.pitch+dy*.0038,-1.18,1.18)
      return
    }
    this.rot.x+=dx*.00435;this.rot.y=clamp(this.rot.y+dy*.0038,-1.18,1.18)
    if(this.mode==='front')this.rot.x=clamp(this.rot.x,-1.46,1.46)
  }
  switchTo(mode:CameraType){
    this.platformWalk=null;this.nextTrainWait=0;this.sim.unattended=false
    this.mode=mode;this.fov=0;this.rot={x:0,y:0};this.offset=0;this.seat=0
    this.train?.setInteriorCar(this.listenerCar)
    this.sitting=false
    this.aimSide=(this.sim.stopped?this.sim.current:this.sim.target).side
  }
  passengerChoice(index:number,sitting:boolean){
    this.platformWalk=null;this.nextTrainWait=0;this.sim.unattended=false
    this.car=clamp(index,0,this.train.cars.length-1)
    this.train.setInteriorCar(this.car)
    if(this.mode==='window'&&sitting)this.switchTo('passenger')
    this.sitting=sitting;this.offset=0;this.seat=0;this.rot={x:0,y:0}
    this.train.cars[this.car].traverse(o=>{
      if(o instanceof T.Mesh){o.castShadow=!o.material.transparent;o.receiveShadow=true}
    })
  }
  walk(forward:number,across:number){
    if(this.platformWalk){
      const st=this.course.stations[this.platformWalk.stationIndex]
      if(!st)return
      const prevX=this.platformWalk.x
      const moveF=-forward*1.35,moveR=across*1.35
      const intendedDx=-moveF*Math.sin(this.platformWalk.yaw)+moveR*Math.cos(this.platformWalk.yaw)
      stepPlatformWalk(this.course,st,this.platformWalk,moveF,moveR)
      // Walk straight through an open train door from the platform to re-board automatically
      if(
        this.doorCooldown<=0&&
        canUseDoors(this.sim)&&
        this.platformWalk.stationIndex===this.sim.current.index&&
        intendedDx*(-st.side)>0.002&&
        Math.abs(prevX-st.side*st.edge)<=0.66
      ){
        const door=findNearbyPlatformDoor(this.course,this.sim.position,st,this.platformWalk.d,this.platformWalk.x,1.1,1.25)
        if(door){
          const keepYaw=this.platformWalk.yaw,keepPitch=this.platformWalk.pitch
          this.platformWalk=null
          this.nextTrainWait=0
          this.sim.unattended=false
          this.mode='passenger'
          this.sitting=false
          this.car=door.carIndex
          this.train.setInteriorCar(this.car)
          this.offset=clamp(door.doorZ-this.train.passenger.z,-this.train.length*.68,this.train.length*.07)
          this.seat=st.side*0.24
          this.rot={x:keepYaw,y:keepPitch}
          this.doorCooldown=0.75
          this.onPlatformChange?.('board',this.car)
        }
      }
      return
    }
    if(this.canWalkInCab){
      const yaw=this.rot.x
      const dOffset=forward*Math.cos(yaw)-across*Math.sin(yaw)
      const dSeat=across*Math.cos(yaw)+forward*Math.sin(yaw)
      this.offset=clamp(this.offset+dOffset,-.18,.45)
      this.seat=clamp(this.seat+dSeat,-this.train.width*.34-this.train.cab.x,this.train.width*.34-this.train.cab.x)
      if(this.doorCooldown<=0&&this.offset>=.34&&dOffset>.002){
        this.enterCabinFromCab()
      }
      return
    }
    if(!this.riding||this.sitting)return
    const len=this.train.length
    const yaw=this.rot.x-(this.mode==='window'?this.aimSide*1.32:0)
    const dOffset=forward*Math.cos(yaw)-across*Math.sin(yaw)
    const dSeat=across*Math.cos(yaw)+forward*Math.sin(yaw)
    this.offset=clamp(this.offset+dOffset,-len*(this.car===0?.76:.68),len*.07)
    this.seat=clamp(this.seat+dSeat,-.56,.58)
    // Walk straight through the front cab partition door in Car 1 to enter the driver's cab
    if(
      this.doorCooldown<=0&&
      this.mode==='passenger'&&
      this.car===0&&
      this.cabinLocalZ()<=-len/2+2.72&&
      Math.abs(this.seat)<=.48&&
      dOffset<-.002
    ){
      this.enterCab()
      return
    }
    // Walk straight through an open cabin door onto the platform automatically (PC WASD & mobile joystick)
    if(this.doorCooldown<=0&&this.mode==='passenger'&&canUseDoors(this.sim)){
      const side=this.sim.current.side
      if(this.seat*side>=0.46&&dSeat*side>0.002){
        const door=findNearbyCabinDoor(this.course,this.sim.position,this.car,this.cabinLocalZ(),1.35)
        if(door){
          const state=createAlightState(this.course,this.sim.current,this.sim.position,this.car,door,{
            offset:this.offset,seat:this.seat,rotX:this.rot.x,rotY:this.rot.y,
          })
          // Keep current look direction so walking straight out feels seamless
          state.yaw=this.rot.x
          state.pitch=this.rot.y
          this.platformWalk=state
          this.nextTrainWait=0
          this.sim.unattended=true
          this.doorCooldown=0.75
          this.onPlatformChange?.('alight',this.car)
        }
      }
    }
  }
  private cabinLocalZ(){
    const t=this.train
    const minZ=-t.length/2+(this.car===0?2.55:2.9)
    return clamp(t.passenger.z+this.offset,minZ,t.length/2-(this.car===t.cars.length-1?2.92:1))
  }
  enterCab(){
    if(!this.train)return
    this.platformWalk=null
    this.nextTrainWait=0
    this.sim.unattended=false
    this.mode='cab'
    this.car=0
    this.sitting=false
    this.train.setInteriorCar(0)
    this.offset=0
    this.seat=0
    this.rot={x:0,y:0}
    this.doorCooldown=0.75
    this.onPlatformChange?.('enter-cab',0)
  }
  enterCabinFromCab(){
    if(!this.train)return
    const t=this.train
    this.platformWalk=null
    this.nextTrainWait=0
    this.sim.unattended=false
    this.mode='passenger'
    this.car=0
    this.sitting=false
    this.train.setInteriorCar(0)
    this.offset=(-t.length/2+2.85)-t.passenger.z
    this.seat=0
    this.rot={x:PI,y:0}
    this.doorCooldown=0.75
    this.onPlatformChange?.('enter-cabin',0)
  }
  nearbyNpc():NpcSpec|null{
    if(!this.train||!this.npcs||this.platformWalk||this.mode!=='passenger'||this.sitting)return null
    return this.npcs.findNearbyNpc(this.car,this.seat,this.cabinLocalZ())
  }
  platformStationName():string|null{
    if(!this.platformWalk)return null
    return this.course.stations[this.platformWalk.stationIndex]?.stop.name??null
  }
  doorAction():{kind:'alight'|'board'|'enter-cab'|'enter-cabin';carIndex:number;stationName:string}|null{
    if(!this.train)return null
    if(!this.platformWalk&&this.mode==='cab'&&(Math.cos(this.rot.x)<-.45||(this.canWalkInCab&&this.offset>=.16))){
      return {kind:'enter-cabin',carIndex:0,stationName:this.sim.current.stop.name}
    }
    if(!this.platformWalk&&this.mode==='passenger'&&!this.sitting&&this.car===0&&this.cabinLocalZ()<=-this.train.length/2+3.25&&Math.abs(this.seat)<=.65){
      return {kind:'enter-cab',carIndex:0,stationName:this.sim.current.stop.name}
    }
    if(!canUseDoors(this.sim))return null
    if(this.platformWalk){
      if(this.platformWalk.stationIndex!==this.sim.current.index)return null
      const door=findNearbyPlatformDoor(this.course,this.sim.position,this.sim.current,this.platformWalk.d,this.platformWalk.x)
      return door?{kind:'board',carIndex:door.carIndex,stationName:this.sim.current.stop.name}:null
    }
    if(this.mode==='passenger'&&!this.sitting){
      const door=findNearbyCabinDoor(this.course,this.sim.position,this.car,this.cabinLocalZ())
      return door?{kind:'alight',carIndex:this.car,stationName:this.sim.current.stop.name}:null
    }
    return null
  }
  togglePlatform():{ok:boolean;kind?:'alight'|'board'|'enter-cab'|'enter-cabin';reason?:string;carIndex?:number}{
    if(!this.train)return {ok:false,reason:'loading'}
    const act=this.doorAction()
    if(act?.kind==='enter-cab'){
      this.enterCab()
      return {ok:true,kind:'enter-cab',carIndex:0}
    }
    if(act?.kind==='enter-cabin'){
      this.enterCabinFromCab()
      return {ok:true,kind:'enter-cabin',carIndex:0}
    }
    if(this.platformWalk){
      if(!canUseDoors(this.sim))return {ok:false,reason:this.sim.speed>=.05?'moving':'closed'}
      if(this.platformWalk.stationIndex!==this.sim.current.index)return {ok:false,reason:'departed'}
      const door=findNearbyPlatformDoor(this.course,this.sim.position,this.sim.current,this.platformWalk.d,this.platformWalk.x)
      if(!door)return {ok:false,reason:'far'}
      const saved=this.platformWalk
      this.platformWalk=null
      this.nextTrainWait=0
      this.sim.unattended=false
      this.mode='passenger'
      this.sitting=false
      this.car=door.carIndex
      this.train.setInteriorCar(this.car)
      this.offset=clamp(door.doorZ-this.train.passenger.z,-this.train.length*.68,this.train.length*.07)
      this.seat=0
      this.rot={x:saved.savedRotX,y:saved.savedRotY}
      return {ok:true,kind:'board',carIndex:this.car}
    }
    if(this.mode!=='passenger'||this.sitting)return {ok:false,reason:'not-cabin'}
    if(!canUseDoors(this.sim))return {ok:false,reason:this.sim.speed>=.05?'moving':'closed'}
    const door=findNearbyCabinDoor(this.course,this.sim.position,this.car,this.cabinLocalZ())
    if(!door)return {ok:false,reason:'far'}
    this.platformWalk=createAlightState(this.course,this.sim.current,this.sim.position,this.car,door,{
      offset:this.offset,seat:this.seat,rotX:this.rot.x,rotY:this.rot.y,
    })
    this.nextTrainWait=0
    this.sim.unattended=true
    return {ok:true,kind:'alight',carIndex:this.car}
  }
  platformStatus():{
    state:'at-station'|'closing'|'departing'|'waiting'|'approaching'
    seconds:number
    warning:boolean
  }|null{
    if(!this.platformWalk)return null
    const st=this.course.stations[this.platformWalk.stationIndex]
    const sim=this.sim
    if(sim.current.index===st.index&&sim.stopped){
      if(sim.phase==='closing')return {state:'closing',seconds:0,warning:true}
      if(sim.phase==='closed')return {state:'departing',seconds:0,warning:true}
      const sec=Math.max(0,Math.ceil(sim.dwell))
      return {state:'at-station',seconds:sec,warning:sim.phase==='open'&&sim.dwell<=3}
    }
    if(sim.phase==='driving'&&sim.target.index===st.index&&sim.position<st.d){
      const eta=Math.max(1,Math.ceil((st.d-sim.position)/Math.max(5.5,sim.speed)))
      return {state:'approaching',seconds:eta,warning:false}
    }
    if(this.nextTrainWait>0){
      return {state:'waiting',seconds:Math.max(1,Math.ceil(this.nextTrainWait)),warning:false}
    }
    return {state:'departing',seconds:0,warning:false}
  }
  reset(){
    if(this.platformWalk){
      const st=this.course.stations[this.platformWalk.stationIndex]
      this.platformWalk.yaw=st?-st.side*(PI/2):0
      this.platformWalk.pitch=-.04
      this.fov=0
      return
    }
    this.fov=0;this.rot={x:0,y:0};this.offset=0;this.seat=0
  }
  resize(w?:number,h?:number){
    if(!w||!h){w=this.canvas.clientWidth||window.innerWidth;h=this.canvas.clientHeight||window.innerHeight}
    const quality=prefs.quality
    const ratio=Math.min(quality==='high'?2:quality==='low'?1:1.55,devicePixelRatio||1)
    const cap=quality==='high'?4200000:quality==='low'?960000:2500000
    const m=this.resolution.scale*Math.min(ratio,Math.sqrt(cap/(w*h)))
    const width=Math.round(w*m),height=Math.round(h*m)
    this.renderer.setSize(width,height,false);this.film.resize(width,height,quality!=='low',quality==='low'?0:4)
    this.camera.aspect=w/h;this.camera.updateProjectionMatrix()
  }
  updateSettings(){
    this.day=lightingMode(prefs.light)
    this.precipitation.setMode(prefs.weather)
    this.reflectionAt=-1
    this.renderer.shadowMap.enabled=prefs.quality!=='low'
    this.passengers?.configure({
      enabled:prefs.passengers,
      animate:prefs.passengerAnim,
      density:prefs.passengerDensity,
      crowdPreset:prefs.passengerCrowd,
    },this.listenerCar)
    this.resolution.reset()
    this.resize()
  }
  private advance(){
    const c=this.course,d=this.platformWalk?this.platformWalk.d:this.sim.position,key=Math.floor(d/len)
    if(key!==this.core){
      this.core=key
      const back=Math.ceil((c.halfTrain+105)/len),front=Math.ceil((c.halfTrain+330)/len)
      for(const [i,b] of this.track)if(i<key-back||i>key+front){b.dispose();this.track.delete(i)}
      for(let i=key-back;i<=key+front;i++){
        if(!this.track.has(i)){
          const b=trackSection(c,this.kit,i*len,(i+1)*len)
          this.track.set(i,b);this.scene.add(b.group)
        }
      }
      for(const [i,b] of this.stations)if(b.st.d<d-340||b.st.d>d+740){b.dispose();this.stations.delete(i)}
      for(const s of c.stations)if(s.d>=d-290&&s.d<d+680&&!this.stations.has(s.index)){
        const station=new Station(c,this.kit,s,this.net,this.scene,this.renderer)
        this.stations.set(s.index,station)
      }
    }
    let budget=true
    for(const s of this.stations.values()){
      if(s.pending){
        const immediate=!this.loaded||s.st.d-d<435
        if(budget||immediate){s.prepare(immediate);budget=false}
      }
      if(!s.pending)s.update(s.st.index===this.sim.current.index?this.sim.doors:0,s.st.d-this.sim.position)
    }
    const isSnow=prefs.weather==='snow'
    const wetAmt=prefs.weather==='rain'?.82:prefs.weather==='storm'||prefs.weather==='thunder'?1:0
    this.city.update(d,this.day,isSnow)
    this.rivers.update(d,this.sim.elapsed,this.day,this.curEnv,this.atmosphere.sunDirection,this.fog.color,this.fog.density,this.precipitation.lightning,wetAmt,isSnow?1:0)
  }
  private locate(){
    const sim=this.sim,c=this.course,d=sim.position,t=this.train
    const front=d+c.halfTrain
    const moving=Math.min(1,sim.speed*.12),time=sim.elapsed
    const strength=prefs.shake?moving:0
    for(let i=0;i<t.cars.length;i++){
      const car=t.cars[i],pos=front-t.length*(i+.5),p=c.coach(pos)
      const yaw=p.yaw
      const sway=strength*(Math.sin((time+i*.3)*4.7)*.003+Math.sin(pos*.59)*.0019+Math.sin(pos*.32)*.0015)
      const cant=clamp(c.curvature(pos)*sim.speed**2*.014,-.036,.036)
      car.position.set(p.x,p.y+Math.cos(pos*3.87)*strength*.0017,p.z)
      car.rotation.set(p.pitch+strength*Math.sin(time*3.8)*.0008,yaw,sway-cant,'YXZ')
      const contact=this.contacts[i]
      contact.position.copy(car.position);contact.position.y+=.034
      contact.rotation.set(p.pitch-PI/2,yaw,0,'YXZ')
    }
    t.update(sim.velocity,sim.notch,sim.left,sim.right,time,sim.stopped?sim.current.stop.name:sim.target.stop.name,sim.stopped,sim.lineSpeed,this.precipitation.wiperAngle)
    const a=t.cars[this.listenerCar]
    const camera=this.camera,mode=this.mode
    const small=Math.max(0,1.28-camera.aspect)
    camera.fov=clamp(viewSettings[mode]+this.fov+small*17,25,92)
    camera.updateProjectionMatrix()
    const face=sim.stopped?sim.current.side:mix(sim.current.side,sim.target.side,smoothstep(.24,.76,sim.progress))
    const turn=this.rot.x
    const tilt=this.rot.y
    if(this.platformWalk){
      const st=c.stations[this.platformWalk.stationIndex]
      const bounds=platformBounds(c,st)
      const p=c.place(this.platformWalk.d,this.platformWalk.x,bounds.floorY+bounds.eyeHeight)
      this.eyeDistance=this.platformWalk.d
      camera.position.set(p.x,p.y,p.z)
      camera.rotation.set(clamp(this.platformWalk.pitch,-1.46,1.46),p.yaw+this.platformWalk.yaw,0,'YXZ')
    }else if(mode==='exterior'){
      const {x:delta,d:pd,height}=exterior(c,front,face,turn,tilt,small)
      this.eyeDistance=pd
      const p=c.place(pd,delta,height)
      this.point.set(p.x,p.y,p.z)
      const a=c.place(front-1.62,delta*.24,t.height*.5+tilt*.9)
      this.focus.set(a.x,a.y,a.z)
      camera.position.copy(this.point);camera.up.copy(worldUp);camera.lookAt(this.focus)
    }else{
      let yaw=0,pitch=0
      if(mode==='cab'){
        this.point.copy(t.cab)
        if(this.canWalkInCab){
          this.point.z=clamp(this.point.z+this.offset,-t.length/2+1.45,-t.length/2+2.08)
          this.point.x=clamp(this.point.x+this.seat,-t.width*.34,t.width*.34)
        }
        pitch=-.127
      }
      if(mode==='front'){this.point.set(0,t.floor+1.36,-t.length/2-.22);pitch=-.046}
      if(mode==='passenger'){
        this.point.copy(t.passenger);pitch=-.089
        if(this.sitting){
          this.point.set(-this.aimSide*(t.width/2-.432),t.floor+1.13,t.doors.length===4?0:(t.doors[1]+t.doors[2])/2)
          yaw=-this.aimSide*1.16;pitch=-.012
        }
      }
      if(mode==='window'){this.point.set(.12*this.aimSide,t.floor+1.4,t.doors.at(-1)!-.08);yaw=-this.aimSide*1.32;pitch=-.04}
      if(this.riding){
        const minZ=-t.length/2+(this.car===0?2.55:2.9)
        this.point.z=clamp(this.point.z+this.offset,minZ,t.length/2-(this.car===t.cars.length-1?2.92:1))
        this.point.x+=this.seat
      }
      this.eyeDistance=front-(this.listenerCar+.5)*t.length-this.point.z
      camera.position.copy(this.point).applyQuaternion(a.quaternion).add(a.position)
      camera.quaternion.copy(a.quaternion)
      camera.rotateY(yaw+turn)
      camera.rotateX(clamp(pitch+tilt-.0015*sim.accel,-1.46,1.46))
    }
  }
  private lights(probes=true,dt=0){
    const sim=this.sim,c=this.course,head=sim.position+c.halfTrain
    const camd=this.eyeDistance
    const s=c.nearest(camd),pt=c.frame(camd)
    const underground=c.tunnel(camd)
    const station=1-smoothstep(s.half-2,s.half+19,Math.abs(camd-s.d))
    evaluateTimeOfDay(resolveTimeValue(prefs.light),this.baseEnv)
    applyWeatherToEnv(this.baseEnv,prefs.weather,this.curEnv)
    const env=this.curEnv
    this.day=lightModeFromParams(env)
    // Camera-relative grading also follows a rear passenger still in the
    // tunnel when the cab has already emerged. The sky can be visible long
    // before direct sun reaches the current eye position.
    let outside=underground?0:1,sky=outside
    for(const gate of this.portals){
      const ray=(camd-gate.at)*gate.out
      if(Math.abs(ray)<28)outside=smoothstep(-19,17,ray)
      if(underground&&ray<=1)sky=Math.max(sky,smoothstep(-210,-42,ray))
    }
    const flash=this.precipitation.lightning*outside
    this.atmosphere.apply(env,dt,sky,flash)
    this.scene.background=dark
    this.scene.backgroundIntensity=1
    this.scene.backgroundBlurriness=0
    this.scene.environment=this.env!.texture
    this.scene.environmentRotation.y=pt.yaw+PI*.25
    const sunPower=clamp(env.sunIntensity/6.2,.028,1)
    const exteriorLight=outside*sunPower
    this.scene.environmentIntensity=.065+.285*station+.36*exteriorLight+flash*.3
    this.ambient.intensity=.091+.58*station+.88*outside*(env.hemiIntensity/1.24)+flash*.85
    this.ambient.color.set(0xe1edff).lerp(env.hemiSky,outside)
    this.ambient.groundColor.set(0x887568).lerp(env.hemiGround,outside)
    const sunDir=this.atmosphere.sunDirection
    this.direct.position.set(pt.x+sunDir.x*36,pt.y+Math.max(sunDir.y,.14)*36,pt.z+sunDir.z*36)
    this.direct.target.position.set(pt.x,pt.y,pt.z)
    this.direct.intensity=.05+1.42*station+2.46*exteriorLight+flash*2.2
    this.direct.color.set(0xf2f8ff).lerp(env.sunColor,outside)
    if(flash>.01)this.direct.color.lerp(flashColor,Math.min(1,flash))
    const luminaire=(light:T.SpotLight,start:number,end:number,sy:number,ey:number)=>{
      const a=c.frame(start),b=c.frame(end)
      light.position.set(a.x,a.y+sy,a.z);light.target.position.set(b.x,b.y+ey,b.z)
    }
    luminaire(this.lamp,head+.33,head+29,2.6,1.35)
    luminaire(this.fill,head+.53,head+12,1.37,.67)
    this.lamp.intensity=mix(132-74*station,mix(8,124,env.lamps),outside)
    this.fill.intensity=mix(63-26*station,mix(4,51,env.lamps),outside)
    // Recycle a fitting only where its falloff is zero on BOTH ends.
    const m=Math.floor((camd-1.25)/7.5)
    for(let i=0;i<this.dots.length;i++){
      const light=this.dots[i],n=m+i-1
      const dist=n*7.5+1.25
      const at=c.nearest(dist)
      const inStation=Math.abs(at.d-dist)<at.half
      const side=n%2===0?-1:1
      const dir=oppositeSign(c)
      const x=inStation?(n%2===0?at.side*2.16:-at.side*1.18):side*(isTube(c,dist)?1.94:1.94)+(side===dir&&!isTube(c,dist)?gapAt(c,dist):0)
      const pos=c.place(dist,x,inStation?3.98:2.55)
      light.color.set(inStation?n%2?0xecf5ff:0xffedcb:0xbbd5ff)
      light.position.set(pos.x,pos.y,pos.z)
      light.intensity=(inStation?17.8:3.1)*(c.tunnel(dist)?1:.42)*(1-smoothstep(9,15,Math.abs(dist-camd)))
    }
    const centre=this.train.cars[this.listenerCar].position
    this.bounce.position.copy(centre).y+=this.train.floor+1.82
    this.bounce.intensity=.92+.84*station
    this.fog.color.copy(dark).lerp(inside,station*.65).lerp(env.fogAway,outside)
    if(flash>.01)this.fog.color.lerp(flashColor,Math.min(.6,flash*.55))
    this.fog.density=mix(.0175-.0057*station,clamp(env.fogDensity*.72,.00009,.00065),outside)
    this.curOutside=outside
    const snowAmt=prefs.weather==='snow'?1:0
    const wetAmt=prefs.weather==='rain'?.82:prefs.weather==='storm'||prefs.weather==='thunder'?1:0
    this.kit.setWeather(snowAmt,wetAmt,outside)
    if(dt>0)this.eyeAdapt+=(outside-this.eyeAdapt)*Math.min(1,dt*1.35)
    else this.eyeAdapt=outside
    const glareOvershoot=Math.max(0,outside-this.eyeAdapt)*(1-env.lamps)*.42
    this.film.exposure=mix(.94-.17*station,clamp(env.exposure*.68,.54,1.05),outside)+glareOvershoot
    this.film.tunnel=(1-outside)*(1-station*.65)
    this.film.speed=sim.speed
    this.film.cab=this.mode==='cab'?1:0
    this.film.wet=this.precipitation.wetness
    this.film.rainTime=this.precipitation.clock
    this.film.wiperAngle=this.precipitation.wiperAngle
    this.film.wiperActive=this.precipitation.wiperActive
    if(probes&&station>.02&&prefs.quality!=='low'&&this.film.colorSpace==='HDR'){
      if(this.reflectionAt!==s.index)this.captureEnvironment(s.index,s.d)
      if(this.localEnv){
        const blend=smoothstep(.02,.96,station)
        this.scene.environment=this.film.blendProbe(this.env!,this.localEnv,blend,this.scene.environmentRotation.y)
        this.scene.environmentRotation.y=0
        this.scene.environmentIntensity=mix(this.scene.environmentIntensity,.16+.52*station,blend)
      }
    }
  }
  /** A train-free radiance probe so the actual lights and coloured walls of a
   * station are present in the polished paint, steel and cab windows. */
  private captureEnvironment(index:number,d:number){
    const at=this.course.frame(d)
    const target=new T.WebGLCubeRenderTarget(256,{type:T.HalfFloatType})
    const camera=new T.CubeCamera(.2,94,target)
    camera.position.set(at.x,at.y+2.22,at.z)
    const objects=[...this.train.cars,...this.contacts,...(this.traffic?.cars??[])]
    const flags=objects.map(o=>o.visible)
    objects.forEach(o=>o.visible=false)
    // Zero power, not visibility. Removing a lamp changes the compiled
    // shader's light count and can force a synchronous driver compilation
    // in the very first reflection face as the train enters each station.
    const localLights=[this.bounce,this.fill,this.lamp,...(this.traffic?[this.traffic.light]:[])]
    const power=localLights.map(light=>light.intensity)
    for(const light of localLights)light.intensity=0
    const shadows=this.renderer.shadowMap.autoUpdate
    this.renderer.shadowMap.autoUpdate=false
    this.renderer.shadowMap.needsUpdate=true
    try{
      camera.update(this.renderer,this.scene)
      this.localEnv?.dispose()
      this.localEnv=this.pmrem!.fromCubemap(target.texture)
      this.reflectionAt=index
    }finally{
      this.renderer.shadowMap.autoUpdate=shadows
      objects.forEach((o,i)=>o.visible=flags[i])
      localLights.forEach((light,i)=>light.intensity=power[i])
      target.dispose()
    }
  }
  render(now=performance.now()){
    if(!this.loaded||this.closed)return
    const dt=this.lastFrameTime?clamp((now-this.lastFrameTime)/1000,.001,.05):1/60
    this.lastFrameTime=now
    if(this.doorCooldown>0)this.doorCooldown=Math.max(0,this.doorCooldown-dt)
    if(this.platformWalk){
      const st=this.course.stations[this.platformWalk.stationIndex]
      const cleared=this.sim.position>st.d+this.course.halfTrain+180
      if(cleared&&st.index<this.sim.final.index){
        if(this.nextTrainWait<=0)this.nextTrainWait=10
        else{
          this.nextTrainWait-=dt
          if(this.nextTrainWait<=0){
            this.nextTrainWait=0
            this.sim.spawnNextTrainFor(st.index)
          }
        }
      }
    }
    if(prefs.quality==='auto'&&this.resolution.sample(now))this.resize()
    this.advance();this.locate()
    const nearStation=this.course.nearest(this.eyeDistance)
    const sheltered=this.course.tunnel(this.eyeDistance)||Math.abs(this.eyeDistance-nearStation.d)<nearStation.half
    this.precipitation.update({
      dt,
      speed:this.sim.speed,
      camMode:this.onPlatform?'exterior':this.mode,
      inTunnel:sheltered,
      underground:this.course.tunnel(this.eyeDistance),
      outside:sheltered?Math.min(.14,this.curOutside):this.curOutside,
      lamps:this.curEnv.lamps,
      camera:this.camera,
      car:this.train.cars[this.listenerCar],
      train:{
        length:this.train.length,
        width:this.train.width,
        height:this.train.height,
        floor:this.train.floor,
        doors:this.train.doors,
        isCabCar:this.listenerCar===0||this.listenerCar===this.train.cars.length-1,
        leftDoor:this.sim.left,
        rightDoor:this.sim.right,
      },
    })
    this.lights(true,dt)
    this.traffic?.update(this.sim.position,this.sim.elapsed)
    this.passengers?.update(dt,this.sim,this.camera,this.listenerCar,new Set(this.stations.keys()))
    if(this.npcs&&this.progress){
      this.npcs.update(this.sim.elapsed,this.sim.speed,this.mode==='passenger'?this.car:-1,this.seat,this.cabinLocalZ(),this.progress)
    }
    this.rivers.renderReflection(this.renderer,this.camera,prefs.quality!=='low')
    this.film.render(this.scene,this.camera)
    this.renderDoorPip()
  }
  private doorCam=new T.PerspectiveCamera(58,16/10,.1,110)
  private doorPrevVp=new T.Vector4()
  private renderDoorPip(){
    const el=document.getElementById('door-cam')
    if(!el||el.hidden)return
    if(this.onPlatform||(this.mode!=='cab'&&this.mode!=='front')||!this.sim.stopped||this.sim.doors<=.02)return
    const rect=el.getBoundingClientRect()
    const canvasRect=this.renderer.domElement.getBoundingClientRect()
    if(rect.width<20||rect.height<20||canvasRect.width<1||canvasRect.height<1)return
    const car=this.train.cars[0]
    if(!car)return
    const side=this.sim.current.side
    // Position camera inside Car 1 looking diagonally across the opening doors & platform
    const localPos=new T.Vector3(-side*(this.train.width*.28),this.train.floor+1.62,this.train.doors[0]-1.35)
    const localLook=new T.Vector3(side*(this.train.width*.68),this.train.floor+1.18,this.train.doors[0]+.25)
    this.doorCam.position.copy(localPos).applyQuaternion(car.quaternion).add(car.position)
    const target=localLook.applyQuaternion(car.quaternion).add(car.position)
    this.doorCam.aspect=rect.width/rect.height
    this.doorCam.updateProjectionMatrix()
    this.doorCam.up.copy(worldUp)
    this.doorCam.lookAt(target)
    const r=this.renderer
    r.getViewport(this.doorPrevVp)
    const sx=this.doorPrevVp.z/canvasRect.width
    const sy=this.doorPrevVp.w/canvasRect.height
    const x=Math.round((rect.left-canvasRect.left)*sx)
    const y=Math.round((canvasRect.bottom-rect.bottom)*sy)
    const w=Math.round(rect.width*sx)
    const h=Math.round(rect.height*sy)
    const prevAuto=r.autoClear
    r.autoClear=false
    r.setScissorTest(true)
    r.setViewport(x,y,w,h)
    r.setScissor(x,y,w,h)
    r.clearDepth()
    r.render(this.scene,this.doorCam)
    r.setScissorTest(false)
    r.setViewport(this.doorPrevVp)
    r.autoClear=prevAuto
  }
  dispose(){
    if(this.closed)return
    this.closed=true;this.signal.abort()
    for(const b of this.track.values())b.dispose()
    for(const b of this.stations.values())b.dispose()
    this.track.clear();this.stations.clear()
    this.city.dispose();this.rivers.dispose();this.atmosphere.dispose();this.precipitation.dispose();this.npcs?.dispose();this.passengers?.dispose();this.traffic?.dispose();this.train?.dispose();this.env?.dispose();this.pmrem?.dispose()
    this.direct.shadow.dispose();this.lamp.shadow.dispose()
    this.localEnv?.dispose();this.shadowPlane.dispose()
    this.kit.dispose();this.film.dispose();this.renderer.dispose()
    this.renderer.forceContextLoss()
    this.scene.clear()
  }
}
