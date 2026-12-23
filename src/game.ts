import type {Network,Journey,Vehicle} from './lines.ts'
import type {Mode} from './simulation.ts'
import {
  CAREER_MISSIONS,
  INCIDENTS,
  gradeForScore,
  loadCareer,
  rankForXp,
  saveCareer,
  type CareerMission,
  type IncidentId,
  type MissionSummary,
} from './career.ts'
import {IncidentAlertUI,MissionResultUI,playCareerAudio} from './career-ui.ts'
export interface Host {
  back:()=>void
  chart:(line:Journey['line'],d:number,dir:Journey['dir'])=>void
  restart:(mode:Mode,plan:Journey,mission?:CareerMission)=>void
  openCareer?:()=>void
  startMission?:(mission:CareerMission)=>void
  help:()=>void
  settings:()=>void
  message:(text:string)=>void
  full:()=>void
  sound:()=>void
  vehicles:()=>{vehicles:Vehicle[];now:number}
}
export type CameraType='cab'|'passenger'|'window'|'exterior'|'front'

import {loadTracks,Course} from './course.ts'
import {Simulation} from './simulation.ts'
import {RailWorld} from './scene/world.ts'
import {RailAudio} from './audio.ts'
import {Hud,views} from './hud.ts'
import {$,prefs,toast,savePrefs} from './ui.ts'
import {tr} from './i18n.ts'
import {TIME_PRESETS,WEATHER_PRESETS} from './scene/timeofday.ts'
import {PauseAdController} from './ads.ts'
import {getNpcSpec,QuestProgressStore,type NpcId,type ProgressEvent} from './npcs.ts'
import './hud.css'

/** Own one local copy of a service. A later live observation must never
 * teleport a player or silently change their braking distance. */
export class Game {
  audioContext?:AudioContext
  private audio:RailAudio
  private net:Network
  private plan:Journey
  private mode:Mode
  private host:Host
  private game:HTMLElement
  private sim!:Simulation
  private world!:RailWorld
  private hud!:Hud
  private ads=new PauseAdController()
  private progress=new QuestProgressStore()
  private userPaused=false
  private stage:'loading'|'on'|'pause'|'route'|'chart'|'finish'|'off'='loading'
  private keys=new Set<string>()
  private abort=new AbortController()
  private raf=0
  private last=0
  private rate=1
  private lastUiTime=0
  private lastObservation=-500
  private lastCamera=0
  private block=0
  private hold=0
  private joy={x:0,y:0,id:-1}
  private quality=prefs.quality
  private light=prefs.light
  private weather=prefs.weather
  private passengersOn=prefs.passengers
  private passengerDensity=prefs.passengerDensity
  private passengerCrowd=prefs.passengerCrowd
  private passengerAnim=prefs.passengerAnim
  private mission?:CareerMission
  private careerPill?:HTMLElement
  private checklistEl?:HTMLElement
  private checklistCollapsed=false
  private departedOnce=false
  private precheck={atc:false,doors:false,brake:false}
  private precheckDone=false
  private lastChecklistHtml=''
  private dispatchLogEl?:HTMLElement
  private approachNotifiedStop=-1
  private lastOverLimitWarn=0
  private incidentUI=new IncidentAlertUI()
  private resultUI=new MissionResultUI()
  private incidentActive=false
  private incidentScoreDelta=0
  private incidentXpBonus=0
  private incidentsTriggered=0
  private incidentsHandled=0
  private usedIncidents=new Set<IncidentId>()
  private driveElapsedForIncident=0
  private nextIncidentAt=28
  private missionCompleted=false
  constructor(net:Network,plan:Journey,mode:Mode,audio:AudioContext|undefined,host:Host,mission?:CareerMission){
    this.net=net;this.plan={...plan};this.mode=mode;this.host=host;this.mission=mission
    this.audioContext=audio;this.audio=new RailAudio(audio,plan.line)
    this.game=$('#game')
    this.nextIncidentAt=mission?(mission.incidentCount>0?24:Infinity):95
  }
  async open(){
    this.host.message(tr('선로 데이터 불러오는 중','Loading tracks'))
    const initAudio=this.audio.init()
    const tracks=await loadTracks()
    if(this.abort.signal.aborted)return
    this.sim=new Simulation(new Course(this.plan.line,this.plan.dir,tracks),this.plan,this.mode)
    this.sim.driverAssist=prefs.assist
    this.sim.headwayEvents=true
    this.audio.setCabinEventListener(clip=>{
      if(clip.startsWith('preacher'))toast(tr('객실 이벤트 · 예수천국 불신지옥 전도사가 나타났습니다','Cabin event · A subway preacher is speaking in the car'))
      else if(clip.startsWith('peddler'))toast(tr('객실 이벤트 · 지하철 잡상인이 물건을 홍보하고 있습니다','Cabin event · A subway peddler is pitching items in the car'))
      else if(clip.startsWith('phone'))toast(tr('객실 이벤트 · 객실에서 큰 소리 통화가 들립니다','Cabin event · Someone is talking loudly on the phone in the car'))
    })
    this.sim.events=name=>{
      this.audio.event(name,this.sim)
      if(name==='depart'){
        this.departedOnce=true
        this.approachNotifiedStop=-1
        this.pushDispatch('관제',`${this.sim.current.stop.name}역 발차 확인. 다음 ${this.sim.target.stop.name}역까지 제한속도(${Math.round(this.sim.lineSpeed)}km/h) 준수 바랍니다.`,'normal')
        this.updateCareerPill()
      }
      if(name==='arrival'){
        this.hud.arrival()
        const lastRes=this.sim.results.at(-1)
        if(lastRes&&this.mission){
          const errM=Math.abs(lastRes.error).toFixed(2)
          const good=Math.abs(lastRes.error)<=this.mission.maxErrorMeters
          this.pushDispatch('관제',`${lastRes.name}역 정차 확인 (오차 ±${errM}m · 승차감 ${lastRes.comfortScore}%).`,good?'ok':'urgent')
        }
        this.updateCareerPill()
        if(this.mission&&!this.missionCompleted&&this.sim.results.length>=this.mission.stopsCount){
          this.completeCareerMission()
        }
      }
      if(name==='headway')toast(tr('앞 열차와의 간격 유지를 위해 잠시 서행·정차합니다','Holding briefly to maintain spacing with the train ahead'))
    }
    this.hud=new Hud(this.game,this.sim,Date.now())
    this.world=new RailWorld($<HTMLCanvasElement>('#view'),this.sim,this.net,'cab',this.host.vehicles())
    this.world.progress=this.progress
    this.world.onPlatformChange=(kind,carIndex)=>{
      this.keys.clear()
      this.hud.showNpcDialog(null,this.progress)
      this.hud.view(this.world.mode,this.world.car,this.world.sitting,this.world.onPlatform)
      this.hud.doorPrompt(this.world.doorAction(),this.world.onPlatform,this.world.platformStatus())
      this.playAudio()
      if(kind==='alight'){
        toast(tr(this.sim.current.stop.name+'역 승강장으로 하차했습니다','Alighted onto '+this.sim.current.stop.en+' platform'),1800)
        this.emitProgress(this.progress.onAlight(this.sim.current.stop.name))
      }
      else if(kind==='board')toast(tr((carIndex+1)+'호차 객실로 탑승했습니다','Boarded Car '+(carIndex+1)),1800)
      else if(kind==='enter-cab')toast(tr('운전실로 이동했습니다','Entered the driver’s cab'),1600)
      else if(kind==='enter-cabin')toast(tr('1호차 객실로 이동했습니다','Entered Car 1 cabin'),1600)
    }
    this.hud.view(this.world.mode)
    this.hud.updateQuest(this.progress,true)
    this.world.onDrag=()=>{if(this.stage==='pause')this.world.render()}
    this.install()
    await Promise.all([this.world.open(this.host.message),initAudio])
  }
  begin(){
    if(this.abort.signal.aborted)return
    this.stage='on';this.last=performance.now()
    this.hud.update(this.rate)
    if(this.mission){
      this.careerPill=document.createElement('div')
      this.careerPill.className='career-hud-pill'
      document.body.appendChild(this.careerPill)
      this.checklistEl=document.createElement('div')
      this.checklistEl.className='career-checklist'
      this.checklistEl.innerHTML=`
        <button type="button" class="career-checklist-head" id="chk-toggle">
          <span>📋 운행 체크리스트 · 무전 지령</span>
          <span id="chk-arrow">▾</span>
        </button>
        <div class="career-checklist-body">
          <div id="chk-body" style="display:flex;flex-direction:column;gap:6px"></div>
          <div class="dispatch-log">
            <div class="dispatch-log-title"><span>📻 종합관제 실시간 지령</span><span>CH-02</span></div>
            <div class="dispatch-log-list" id="dispatch-list"></div>
          </div>
        </div>
      `
      this.dispatchLogEl=this.checklistEl.querySelector<HTMLElement>('#dispatch-list')??undefined
      this.checklistEl.querySelector('#chk-toggle')?.addEventListener('click',()=>{
        this.checklistCollapsed=!this.checklistCollapsed
        this.checklistEl?.classList.toggle('collapsed',this.checklistCollapsed)
        const arrow=this.checklistEl?.querySelector('#chk-arrow')
        if(arrow)arrow.textContent=this.checklistCollapsed?'▸':'▾'
      })
      this.checklistEl.addEventListener('click',ev=>{
        const btn=(ev.target as HTMLElement).closest<HTMLButtonElement>('[data-precheck]')
        if(!btn)return
        const key=btn.dataset.precheck
        if(key==='all'){
          this.precheck={atc:true,doors:true,brake:true}
        }else if(key==='atc'||key==='doors'||key==='brake'){
          this.precheck[key]=!this.precheck[key]
        }
        if(this.precheck.atc&&this.precheck.doors&&this.precheck.brake&&!this.precheckDone){
          this.precheckDone=true
          if(this.sim.phase==='open')this.sim.dwell=0.6
          this.pushDispatch('기관사','ATC·출입문·제동장치 출발 전 점검 완료.','ok')
          this.pushDispatch('관제','수신 완료. 출입문 닫힘 확인 후 안전 운행하십시오.','ok')
          toast('✅ 출발 전 점검 완료! 출입문이 닫히면 출발하세요.',2600)
        }
        this.updateCareerPill()
      })
      document.body.appendChild(this.checklistEl)
      this.pushDispatch('관제',`${this.mission.startStationName}역 승강장 대기 중. 출발 전 기관실 3항목 점검 후 발차하십시오.`,'normal')
      this.updateCareerPill()
      if(!prefs.muted)playCareerAudio('/audio/career/career_start.mp3',prefs.voiceVolume||0.9)
    }
    this.frame(this.last)
    if(!this.audioContext||!this.audio.ready)toast(tr('오디오를 시작할 수 없습니다. 사운드 설정을 확인해 주세요.','Audio couldn’t start. Check your sound settings.'))
  }
  private pushDispatch(sender:string,text:string,tone:'normal'|'ok'|'urgent'='normal'){
    if(!this.dispatchLogEl)return
    const now=new Date()
    const hh=String(now.getHours()).padStart(2,'0')
    const mm=String(now.getMinutes()).padStart(2,'0')
    const ss=String(now.getSeconds()).padStart(2,'0')
    const div=document.createElement('div')
    div.className=`dispatch-msg ${tone==='normal'?'':tone}`
    div.innerHTML=`<span class="dispatch-time">[${hh}:${mm}:${ss}]</span><strong>${sender}:</strong> ${text}`
    this.dispatchLogEl.appendChild(div)
    while(this.dispatchLogEl.children.length>16){
      this.dispatchLogEl.removeChild(this.dispatchLogEl.firstChild!)
    }
    this.dispatchLogEl.scrollTop=this.dispatchLogEl.scrollHeight
  }
  private updateCareerPill(){
    if(!this.mission)return
    const results=this.sim?.results??[]
    const stopsDone=results.length
    if(this.careerPill){
      this.careerPill.innerHTML=`<span>🎯 ${this.mission.order}단계 · ${this.mission.difficultyLabel}</span><span>정차 ${stopsDone}/${this.mission.stopsCount}역</span>${this.mission.incidentCount>0?`<span>🚨 대응 ${this.incidentsHandled}/${this.mission.incidentCount}</span>`:''}`
    }
    const body=this.checklistEl?.querySelector('#chk-body')
    if(!body)return

    if(!this.precheckDone){
      const html=`
        <div style="font-size:11px;color:#fde68a;margin-bottom:2px">출발 전 기관실 점검을 완료하세요 (완료 전 출입문 개방 유지)</div>
        <button type="button" class="chk-item ${this.precheck.atc?'done':''}" data-precheck="atc" style="width:100%;border:0;cursor:pointer;text-align:left">
          <span>${this.precheck.atc?'✅':'⬜'} ATC 신호 · 속도계 확인</span>
          <span class="chk-val">${this.precheck.atc?'양호':'점검'}</span>
        </button>
        <button type="button" class="chk-item ${this.precheck.doors?'done':''}" data-precheck="doors" style="width:100%;border:0;cursor:pointer;text-align:left">
          <span>${this.precheck.doors?'✅':'⬜'} 출입문 · 승강장 안전 확인</span>
          <span class="chk-val">${this.precheck.doors?'양호':'점검'}</span>
        </button>
        <button type="button" class="chk-item ${this.precheck.brake?'done':''}" data-precheck="brake" style="width:100%;border:0;cursor:pointer;text-align:left">
          <span>${this.precheck.brake?'✅':'⬜'} 제동 장치 · 비상 인터폰 확인</span>
          <span class="chk-val">${this.precheck.brake?'양호':'점검'}</span>
        </button>
        <button type="button" data-precheck="all" style="margin-top:4px;width:100%;padding:7px;border-radius:8px;border:0;background:#00a84d;color:#fff;font-size:12px;font-weight:800;cursor:pointer">✅ 일괄 점검 완료 · 출발 준비</button>
      `
      if(html!==this.lastChecklistHtml){this.lastChecklistHtml=html;body.innerHTML=html}
      return
    }

    const departed=this.departedOnce||(this.sim?.phase==='driving')||stopsDone>0
    const stopsOk=stopsDone>=this.mission.stopsCount
    const avgErr=stopsDone?results.reduce((a,b)=>a+Math.abs(b.error),0)/stopsDone:0
    const errOk=stopsDone===0?true:avgErr<=this.mission.maxErrorMeters
    const comfort=this.sim?.comfort??100
    const comfortOk=comfort>=this.mission.minComfort
    const incOk=this.incidentsHandled>=this.mission.incidentCount

    const rows=[
      {
        label:'출발 및 정상 주행',
        val:departed?'완료':'대기',
        cls:departed?'done':'',
      },
      {
        label:`목표 역 정차`,
        val:`${stopsDone}/${this.mission.stopsCount}역`,
        cls:stopsOk?'done':'',
      },
      {
        label:`정지선 오차 (±${this.mission.maxErrorMeters}m)`,
        val:stopsDone?`±${avgErr.toFixed(2)}m`:'측정 대기',
        cls:stopsDone?(errOk?'done':'warn'):'',
      },
      {
        label:`승차감 유지 (${this.mission.minComfort}%↑)`,
        val:`${comfort}%`,
        cls:comfortOk?'done':'warn',
      },
    ]
    if(this.mission.incidentCount>0){
      rows.push({
        label:'객실 비상상황 대응',
        val:`${this.incidentsHandled}/${this.mission.incidentCount}건`,
        cls:incOk?'done':'',
      })
    }
    const html=rows.map(r=>`
      <div class="chk-item ${r.cls}">
        <span>${r.cls==='done'?'✅':r.cls==='warn'?'⚠️':'⬜'} ${r.label}</span>
        <span class="chk-val">${r.val}</span>
      </div>
    `).join('')
    if(html!==this.lastChecklistHtml){this.lastChecklistHtml=html;body.innerHTML=html}
  }
  private maybeTriggerIncident(dt:number){
    if(this.incidentActive||this.missionCompleted||this.sim.mode!=='drive')return
    if(this.sim.phase!=='driving'||this.sim.speed<3)return
    if(this.mission&&this.incidentsTriggered>=this.mission.incidentCount)return
    this.driveElapsedForIncident+=dt
    if(this.driveElapsedForIncident<this.nextIncidentAt)return

    const pool:IncidentId[]=this.mission&&this.mission.incidentPool.length>0
      ?this.mission.incidentPool
      :['drunk','fight','door','medical','smoke']
    const available=pool.filter(id=>!this.usedIncidents.has(id))
    const chosenId=(available.length?available:pool)[Math.floor(Math.random()*(available.length?available.length:pool.length))]
    const spec=INCIDENTS[chosenId]
    if(!spec)return

    this.usedIncidents.add(chosenId)
    this.incidentActive=true
    this.incidentsTriggered++
    this.nextIncidentAt=this.driveElapsedForIncident+48

    const vol=prefs.muted?0:(prefs.voiceVolume||0.9)
    this.pushDispatch('긴급',`[${spec.carLabel}] ${spec.title} — 즉시 대응 요망!`,'urgent')
    this.incidentUI.show(spec,vol,opt=>{
      this.incidentActive=false
      if(!opt){
        this.incidentScoreDelta-=18
        this.pushDispatch('관제','비상상황 응답 지연! 안전 점수가 감점되었습니다.','urgent')
        toast('⚠️ 비상상황 응답 시간 초과! 안전 점수가 감점되었습니다.',3200)
      }else{
        this.incidentScoreDelta+=opt.scoreDelta
        this.incidentXpBonus+=opt.xpBonus
        if(opt.isOptimal)this.incidentsHandled++
        this.pushDispatch('관제',opt.feedback,opt.isOptimal?'ok':'urgent')
        toast(opt.feedback,3400)
      }
      this.updateCareerPill()
    })
  }
  private completeCareerMission(){
    if(!this.mission||this.missionCompleted)return
    this.missionCompleted=true
    this.incidentUI.hide()
    this.stage='finish'
    this.keys.clear()
    this.playAudio()

    const results=this.sim.results.slice(0,this.mission.stopsCount)
    const avgBase=results.length?results.reduce((a,b)=>a+b.score,0)/results.length:70
    const avgErr=results.length?results.reduce((a,b)=>a+Math.abs(b.error),0)/results.length:0
    const avgComfort=results.length?Math.round(results.reduce((a,b)=>a+b.comfortScore,0)/results.length):85
    const finalScore=Math.max(0,Math.min(100,Math.round(avgBase+this.incidentScoreDelta)))
    const passed=finalScore>=60&&avgErr<=this.mission.maxErrorMeters+1.5
    const grade=gradeForScore(finalScore)

    const rec=loadCareer()
    const oldRank=rankForXp(rec.xp)
    const gainedXp=(passed?this.mission.rewardXp:Math.round(this.mission.rewardXp*0.35))+this.incidentXpBonus
    rec.xp+=gainedXp
    rec.stationsServed+=results.length
    rec.incidentsResolved+=this.incidentsHandled
    if(passed){
      const prev=rec.completedMissions[this.mission.id]
      if(!prev||finalScore>=prev.bestScore){
        rec.completedMissions[this.mission.id]={grade,bestScore:finalScore}
      }
    }
    const newRank=rankForXp(rec.xp)
    const promoted=newRank.level>oldRank.level
    saveCareer(rec)

    const summary:MissionSummary={
      mission:this.mission,
      passed,
      grade,
      finalScore,
      avgErrorMeters:avgErr,
      avgComfort,
      incidentsTotal:this.incidentsTriggered,
      incidentsHandled:this.incidentsHandled,
      gainedXp,
      oldRank,
      newRank,
      promoted,
    }
    const nextMission=passed?CAREER_MISSIONS.find(m=>m.order===this.mission!.order+1):undefined
    const vol=prefs.muted?0:(prefs.voiceVolume||0.9)
    this.resultUI.show(summary,vol,{
      onNext:nextMission?()=>{this.host.startMission?.(nextMission)}:undefined,
      onRetry:()=>{this.host.restart('drive',this.plan,this.mission)},
      onHub:()=>{this.host.back();this.host.openCareer?.()},
    })
  }
  private frame=(t:number)=>{
    if(this.stage==='off')return
    this.raf=requestAnimationFrame(this.frame)
    const dt=Math.max(0,(t-this.last)/1000)
    this.last=Math.max(t,this.last)
    if(this.stage!=='on')return
    // The integrator already substeps at 60 Hz. Consume the entire visible
    // frame interval, including a loading hitch. A long OS suspension is
    // a real pause, never an unseen drive past a station.
    if(dt>2){this.autoPause();return}
    const s=this.sim
    if(s.plan.train?.basis==='live'&&t-this.lastObservation>=300){
      const data=this.host.vehicles()
      s.observe(data.vehicles.find(v=>v.id===s.plan.train?.id),data.now,Date.now(),this.rate)
      this.lastObservation=t
    }
    if(this.keys.size){
      const n=(k:string)=>Number(this.keys.has(k))
      this.world.walk((n('KeyS')-n('KeyW'))*dt*1.57,(n('KeyD')-n('KeyA'))*dt)
    }
    if(Math.abs(this.joy.x)>.04||Math.abs(this.joy.y)>.04){
      if(this.world.riding||this.world.onPlatform||this.world.canWalkInCab)this.world.walk(this.joy.y*dt*1.65,this.joy.x*dt*1.15)
      else this.world.look(this.joy.x*dt*260,this.joy.y*dt*210)
    }
    if(this.mission&&!this.precheckDone&&s.phase==='open'){
      s.dwell=Math.max(s.dwell,3)
    }
    s.step(dt*this.rate)
    this.maybeTriggerIncident(dt*this.rate)
    this.emitProgress(this.progress.onStep(dt,{
      currentStationName:s.current.stop.name,
      stopped:s.stopped,
      onPlatform:this.world.onPlatform,
      platformStationName:this.world.platformStationName(),
    }))
    this.world.render(t)
    if(t-this.lastUiTime>40||dt===0){
      this.hud.update(this.rate);this.lastUiTime=t
      this.hud.doorPrompt(this.world.doorAction(),this.world.onPlatform,this.world.platformStatus())
      const nearNpc=this.world.nearbyNpc()
      if(this.hud.dialogNpc&&(!nearNpc||nearNpc.id!==this.hud.dialogNpc.id)){
        this.hud.showNpcDialog(null,this.progress)
      }
      this.hud.npcPrompt(nearNpc,this.progress)
      this.hud.updateQuest(this.progress)
      this.hud.updateBgm(this.audio.bgmTrack,this.audio.bgmPlaying,prefs.bgm&&!prefs.muted)
      this.hud.updateDoorCam(this.world.mode,this.world.onPlatform)
      if(this.mission){
        if(this.sim.phase==='driving'&&this.sim.remaining<350&&this.sim.remaining>40&&this.approachNotifiedStop!==this.sim.target.index){
          this.approachNotifiedStop=this.sim.target.index
          this.pushDispatch('관제',`${this.sim.target.stop.name}역 진입 중! 정지선 ±${this.mission.maxErrorMeters}m 이내 정밀 정차 준비하십시오.`,'normal')
        }
        if(this.sim.overLimit&&t-this.lastOverLimitWarn>12000){
          this.lastOverLimitWarn=t
          this.pushDispatch('경고',`제한속도(${Math.round(this.sim.lineSpeed)}km/h) 초과! 즉시 감속하십시오.`,'urgent')
        }
        this.updateCareerPill()
      }
      this.playAudio()
    }
    if(s.phase==='end')this.pause(true)
  }
  private playAudio(){
    if(this.sim&&this.world)this.audio.update(this.sim,this.world.mode,this.stage!=='on',prefs.muted?0:prefs.volume,this.rate,this.world.listenerCar,this.world.traffic?.distance,prefs.bgm,prefs.weather,prefs.light,prefs.muted?0:prefs.bgmVolume,prefs.muted?0:prefs.voiceVolume)
  }
  private install(){
    const signal=this.abort.signal
    const resize=()=>{this.world.resize();if(this.stage!=='loading')this.world.render()}
    window.addEventListener('resize',resize,{signal})
    window.addEventListener('keyup',e=>this.keys.delete(e.code),{signal})
    const updateJoy=(el:HTMLElement,cx:number,cy:number)=>{
      const rect=el.getBoundingClientRect()
      const maxR=rect.width*.34
      let dx=cx-(rect.left+rect.width*.5)
      let dy=cy-(rect.top+rect.height*.5)
      const dist=Math.hypot(dx,dy)
      if(dist>maxR){dx=dx/dist*maxR;dy=dy/dist*maxR}
      this.joy.x=dx/maxR;this.joy.y=dy/maxR
      const knob=el.querySelector<HTMLElement>('.vjoy-knob')
      if(knob)knob.style.transform=`translate3d(${dx.toFixed(1)}px,${dy.toFixed(1)}px,0)`
    }
    const resetJoy=()=>{
      this.joy.x=0;this.joy.y=0;this.joy.id=-1
      const el=this.game.querySelector<HTMLElement>('#vjoy')
      if(el){
        el.classList.remove('active')
        const knob=el.querySelector<HTMLElement>('.vjoy-knob')
        if(knob)knob.style.transform='translate3d(0,0,0)'
      }
    }
    window.addEventListener('blur',()=>{this.keys.clear();this.clearRepeat();resetJoy()},{signal})
    window.addEventListener('pointerup',e=>{this.clearRepeat();if(this.joy.id===e.pointerId)resetJoy()},{signal})
    window.addEventListener('pointercancel',e=>{this.clearRepeat();if(this.joy.id===e.pointerId)resetJoy()},{signal})
    this.game.addEventListener('click',e=>{
      const button=(e.target as HTMLElement).closest<HTMLButtonElement>('button')
      if(!button||button.disabled)return
      button.blur()
      const {act,view,npc}=button.dataset
      if(view)this.view(view as CameraType)
      if(act&&(!this.block||performance.now()-this.block>260||!['brake','power'].includes(act)))this.action(act,npc)
    },{signal})
    this.game.addEventListener('pointerdown',e=>{
      const joyEl=(e.target as HTMLElement).closest<HTMLElement>('#vjoy')
      if(joyEl){
        e.stopPropagation();e.preventDefault()
        this.joy.id=e.pointerId
        joyEl.setPointerCapture(e.pointerId)
        joyEl.classList.add('active')
        updateJoy(joyEl,e.clientX,e.clientY)
        return
      }
      const btn=(e.target as HTMLElement).closest<HTMLButtonElement>('button')
      const act=btn?.dataset.act
      if(btn?.disabled||!act||!['brake','power'].includes(act))return
      this.clearRepeat()
      this.hold=window.setTimeout(()=>{
        const repeat=()=>{
          this.block=performance.now();this.action(act)
          this.hold=window.setTimeout(repeat,135)
        }
        repeat()
      },305)
    },{signal})
    this.game.addEventListener('pointermove',e=>{
      if(this.joy.id!==e.pointerId)return
      const joyEl=this.game.querySelector<HTMLElement>('#vjoy')
      if(joyEl){e.stopPropagation();updateJoy(joyEl,e.clientX,e.clientY)}
    },{signal})
    this.game.addEventListener('contextmenu',e=>e.preventDefault(),{signal})
    $('#view').addEventListener('webglcontextlost',e=>{
      e.preventDefault();this.autoPause()
      toast(tr('3D 렌더링이 중단되었습니다. 그래픽 설정을 낮춰 다시 시도해 주세요.','3D rendering stopped. If you can’t resume, lower the graphics quality in Settings and restart your trip.'),7000)
    },{signal})
  }
  private clearRepeat=()=>{window.clearTimeout(this.hold);this.hold=0}
  private emitProgress(events:ProgressEvent[]){
    if(!events.length)return
    for(const ev of events){
      toast(tr(ev.messageKo,ev.messageEn),ev.type==='quest-warn'?2400:3200)
      if(ev.type==='quest-complete'&&ev.npc){
        this.audio.playNpcVoice(ev.npc.id,'done',prefs.muted?0:prefs.voiceVolume)
      }
    }
    this.hud.updateQuest(this.progress,true)
    if(this.hud.dialogNpc)this.hud.showNpcDialog(this.hud.dialogNpc,this.progress)
  }
  private view(mode:CameraType){
    this.hud.showNpcDialog(null,this.progress)
    this.world.switchTo(mode);this.hud.view(mode,this.world.car,this.world.sitting,this.world.onPlatform);this.hud.doorPrompt(this.world.doorAction(),this.world.onPlatform,this.world.platformStatus());this.hud.npcPrompt(this.world.nearbyNpc(),this.progress);this.keys.clear();this.playAudio()
  }
  private speed(){this.rate=this.rate===1?2:this.rate===2?4:1;this.hud.update(this.rate)}
  private swap(){
    const s=this.sim
    s.switchMode();this.hud.mode()
    if(s.mode==='drive')this.view('cab')
    else this.hud.view(this.world.mode,this.world.car,this.world.sitting,this.world.onPlatform)
    this.hud.update(this.rate)
  }
  private action(k:string,arg?:string){
    const s=this.sim
    if(this.stage==='loading'||this.stage==='off')return
    switch(k){
      case 'pause':case 'resume':this.togglePause();return
      case 'exit':this.userPaused=false;this.ads.hide();this.host.back();return
      case 'chart':
        if(this.stage==='on'){
          this.userPaused=false;this.ads.hide()
          this.stage='chart';this.keys.clear();this.clearRepeat();this.playAudio()
          this.host.chart(s.course.line,s.course.chainage(s.position),s.course.dir)
        }
        return
      case 'line':this.route();return
      case 'route-close':this.resume();return
      case 'restart':this.userPaused=false;this.ads.hide();this.host.restart(s.mode,this.plan);return
      case 'turn':this.userPaused=false;this.ads.hide();this.host.restart(s.mode,{line:this.plan.line,start:s.final.i,dir:this.plan.dir===1?-1:1});return
      case 'settings':this.host.settings();return
      case 'help':this.host.help();return
      case 'full':this.host.full();return
      case 'sound':this.host.sound();return
    }
    if(this.stage!=='on')return
    switch(k){
      case 'hide':this.hud.toggle();break
      case 'minimap-fold':this.hud.toggleMinimap();break
      case 'door-cam':this.view('passenger');break
      case 'prev-car':case 'next-car':case 'seat':{
        const car=this.world.car+(k==='prev-car'?-1:k==='next-car'?1:0)
        this.world.passengerChoice(car,k==='seat'?!this.world.sitting:this.world.sitting)
        this.hud.view(this.world.mode,this.world.car,this.world.sitting)
        break
      }
      case 'speed':this.speed();break
      case 'follow':
        s.followEnabled=!s.followEnabled
        if(s.followEnabled)this.rate=1
        this.lastObservation=-500
        break
      case 'swap':this.swap();break
      case 'assist':
        prefs.assist=!prefs.assist;s.driverAssist=prefs.assist;savePrefs()
        toast(prefs.assist?tr('제동 보조를 켰습니다','Brake assist on'):tr('제동 보조를 껐습니다','Brake assist off'),1800);break
      case 'cycle-time':{
        const idx=(TIME_PRESETS.findIndex(p=>p.id===prefs.light)+1)%TIME_PRESETS.length
        const next=TIME_PRESETS[idx]
        prefs.light=next.id;savePrefs();this.applySettings()
        toast(`${tr('시간대','Time')}: ${tr(next.ko,next.en)}`,2000);break
      }
      case 'cycle-weather':{
        const idx=(WEATHER_PRESETS.findIndex(w=>w.id===prefs.weather)+1)%WEATHER_PRESETS.length
        const next=WEATHER_PRESETS[idx]
        prefs.weather=next.id;savePrefs();this.applySettings()
        toast(`${tr('날씨','Weather')}: ${tr(next.ko,next.en)}`,2000);break
      }
      case 'bgm-toggle':
        prefs.bgm=!prefs.bgm
        if(prefs.bgm&&prefs.muted)prefs.muted=false
        savePrefs()
        this.playAudio()
        this.hud.updateBgm(this.audio.bgmTrack,this.audio.bgmPlaying,prefs.bgm&&!prefs.muted)
        break
      case 'bgm-prev':
      case 'bgm-next':
        if(!prefs.bgm){prefs.bgm=true;savePrefs()}
        if(prefs.muted){prefs.muted=false;savePrefs()}
        this.audio.stepBgm(k==='bgm-next'?1:-1)
        this.playAudio()
        this.hud.updateBgm(this.audio.bgmTrack,true,true)
        break
      case 'power':s.setNotch(s.notch+1);break
      case 'brake':s.setNotch(s.notch-1);break
      case 'neutral':s.setNotch(0);break
      case 'emergency':s.setNotch(-9);break
      case 'quest-toggle':
        this.hud.toggleQuestPanel(this.progress)
        break
      case 'quest-cancel':
        this.progress.cancelQuest()
        this.hud.updateQuest(this.progress,true)
        if(this.hud.dialogNpc)this.hud.showNpcDialog(this.hud.dialogNpc,this.progress)
        toast(tr('진행 중인 의뢰를 포기했습니다','Quest cancelled'),1800)
        break
      case 'npc-talk':{
        const near=this.world.nearbyNpc()
        if(near){
          this.hud.showNpcDialog(near,this.progress)
          this.audio.playNpcVoice(near.id,this.progress.isCompleted(near.id)?'done':'ask',prefs.muted?0:prefs.voiceVolume)
        }
        break
      }
      case 'npc-close':
        this.audio.stopNpcVoice()
        this.hud.showNpcDialog(null,this.progress)
        break
      case 'npc-accept':{
        const id=(arg||this.hud.dialogNpc?.id) as NpcId|undefined
        if(!id)break
        const res=this.progress.acceptQuest(id,this.sim.current.stop.name,this.sim.stopped)
        const npc=getNpcSpec(id)
        if(res.ok){
          this.hud.showNpcDialog(null,this.progress)
          this.hud.updateQuest(this.progress,true)
          toast(tr(`${npc.nameKo} 의뢰 수락: ${npc.objectiveKo}`,`Accepted ${npc.nameEn} quest: ${npc.objectiveEn}`),2800)
        }else if(res.reason==='busy'){
          toast(tr('이미 진행 중인 의뢰가 있습니다. 먼저 완료하거나 포기해 주세요.','You already have an active quest. Complete or cancel it first.'),2200)
        }
        break
      }
      case 'board-toggle':{
        const dAct=this.world.doorAction()
        if(dAct?.kind==='transfer'&&dAct.transfer){
          const targetLine=this.net[dAct.transfer.lineCode]
          if(targetLine){
            this.userPaused=false;this.ads.hide()
            toast(tr(`${targetLine.name} 승강장으로 환승합니다`,`Transferring to ${targetLine.en}`),2200)
            this.host.restart(s.mode,{line:targetLine,start:dAct.transfer.stopIndex,dir:1})
            break
          }
        }
        const nearNpc=this.world.nearbyNpc()
        if(nearNpc&&!dAct){
          if(this.hud.dialogNpc){
            if(!this.progress.isCompleted(nearNpc.id)&&!this.progress.activeQuest){
              this.action('npc-accept',nearNpc.id)
            }else{
              this.hud.showNpcDialog(null,this.progress)
            }
          }else{
            this.hud.showNpcDialog(nearNpc,this.progress)
            this.audio.playNpcVoice(nearNpc.id,this.progress.isCompleted(nearNpc.id)?'done':'ask',prefs.muted?0:prefs.voiceVolume)
          }
          break
        }
        const res=this.world.togglePlatform()
        if(res.ok){
          if(res.kind==='enter-cab'||res.kind==='enter-cabin')break
          this.keys.clear()
          this.hud.view(this.world.mode,this.world.car,this.world.sitting,this.world.onPlatform)
          this.hud.doorPrompt(this.world.doorAction(),this.world.onPlatform,this.world.platformStatus())
          if(res.kind==='alight'){
            toast(tr(this.sim.current.stop.name+'역 승강장으로 하차했습니다 (WASD 이동)','Alighted onto '+this.sim.current.stop.en+' platform (WASD to walk)'),2200)
            this.emitProgress(this.progress.onAlight(this.sim.current.stop.name))
          }
          else toast(tr(((res.carIndex??0)+1)+'호차 객실로 탑승했습니다','Boarded Car '+((res.carIndex??0)+1)),1800)
        }else if(res.reason==='moving'){
          toast(tr('열차가 운행 중일 때는 승하차할 수 없습니다','Cannot board or alight while the train is moving'),1800)
        }else if(res.reason==='closed'){
          toast(tr('출입문이 열렸을 때만 승하차할 수 있습니다','Doors must be open to board or alight'),1800)
        }else if(res.reason==='departed'){
          toast(tr('열차가 이미 출발했습니다 · 시점(1-5)으로 복귀하세요','Train has departed · Press 1-5 to return'),2200)
        }else if(res.reason==='far'){
          toast(tr('열차 출입문 가까이에서 E 키를 눌러 주세요','Move closer to an open train door and press E'),1800)
        }
        break
      }
      case 'door':
        if(s.mode==='ride')return
        if(s.phase==='missed'||s.phase==='driving')s.recover()
        else s.useDoor()
        break
    }
    this.hud.update(this.rate)
  }
  key(ev:KeyboardEvent){
    if(this.stage==='off'||this.stage==='loading')return
    const code=ev.code
    if(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Tab'].includes(code)&&code!=='Tab')ev.preventDefault()
    if(code==='Escape'||code==='KeyP'){
      if(!ev.repeat)this.togglePause()
      return
    }
    if(this.stage!=='on')return
    if((this.world.onPlatform||this.world.riding||this.world.canWalkInCab)&&['KeyW','KeyS','KeyA','KeyD'].includes(code)){
      this.keys.add(code);return
    }
    if(ev.repeat&&!['KeyW','KeyS','ArrowUp','ArrowDown'].includes(code))return
    if(ev.repeat&&performance.now()-this.lastCamera<105)return
    if(ev.repeat)this.lastCamera=performance.now()
    const mapping:Record<string,string>={
      ArrowUp:'power',KeyW:'power',ArrowDown:'brake',KeyS:'brake',
      KeyN:'neutral',Space:'door',KeyB:'emergency',KeyC:'swap',KeyH:'hide',KeyT:'speed',KeyL:'line',KeyG:'chart',KeyE:'board-toggle'
    }
    if(mapping[code])return this.action(mapping[code])
    if(code==='KeyV')return this.view(views[(views.findIndex(v=>v[0]===this.world.mode)+1)%views.length][0])
    if(/^Digit[1-5]$/.test(code))return this.view(views[Number(code.slice(-1))-1][0])
    if(code==='KeyR')this.world.reset()
    if(code==='KeyO')this.action('cycle-time')
    if(code==='KeyK')this.action('cycle-weather')
  }
  private pause(end=false,byUser=false){
    if(this.hud.hidden)this.hud.toggle()
    this.userPaused=!end&&byUser
    this.stage=end?'finish':'pause'
    this.keys.clear();this.clearRepeat();this.playAudio()
    this.hud.pause(end)
    void this.ads.sync(this.stage,this.userPaused,this.hud.pauseAdContainer())
  }
  autoPause(){
    if(this.stage==='on')this.pause(false,false)
  }
  get onMap(){return this.stage==='chart'}
  refreshLanguage(){
    if(!this.hud||!this.world||this.stage==='off')return
    this.hud.refreshLanguage()
    this.world.refreshLanguage()
    this.hud.view(this.world.mode,this.world.car,this.world.sitting)
    this.hud.updateQuest(this.progress,true)
    this.hud.update(this.rate)
    if(this.stage==='pause'||this.stage==='finish'){
      this.hud.pause(this.stage==='finish')
      void this.ads.sync(this.stage,this.userPaused,this.hud.pauseAdContainer())
    }
    if(this.stage==='route')this.hud.route()
  }
  fromMap(){
    if(!this.onMap)return
    this.world.resize()
    this.resume()
  }
  private togglePause(){
    if(this.stage==='on')this.pause(false,true)
    else if(this.stage==='pause'||this.stage==='route')this.resume()
  }
  private route(){
    this.userPaused=false;this.ads.hide()
    this.stage='route';this.keys.clear();this.clearRepeat();this.hud.route();this.playAudio()
  }
  private resume(){
    this.userPaused=false;this.ads.hide()
    $('#route-layer').hidden=true;$('#pause-layer').hidden=true
    this.stage='on';this.last=performance.now()
    if(this.audioContext?.state==='suspended')void this.audioContext.resume().catch(()=>{})
    this.playAudio()
  }
  passengerStats(){
    return this.world?.passengers?.getStats()
  }
  applySettings(){
    if(!this.world||!this.sim)return
    if(this.quality!==prefs.quality||this.light!==prefs.light||this.weather!==prefs.weather||
       this.passengersOn!==prefs.passengers||this.passengerDensity!==prefs.passengerDensity||
       this.passengerCrowd!==prefs.passengerCrowd||this.passengerAnim!==prefs.passengerAnim){
      this.world.updateSettings()
      this.quality=prefs.quality;this.light=prefs.light;this.weather=prefs.weather
      this.passengersOn=prefs.passengers;this.passengerDensity=prefs.passengerDensity
      this.passengerCrowd=prefs.passengerCrowd;this.passengerAnim=prefs.passengerAnim
      if(this.stage!=='loading')this.world.render()
    }
    this.sim.driverAssist=prefs.assist
    if(this.stage==='pause'||this.stage==='finish'){
      this.hud.pause(this.stage==='finish')
      void this.ads.sync(this.stage,this.userPaused,this.hud.pauseAdContainer())
    }
    this.playAudio()
  }
  dispose(reuseAudio=false){
    this.userPaused=false;this.ads.dispose()
    this.incidentUI.dispose();this.resultUI.dispose();this.careerPill?.remove();this.checklistEl?.remove()
    this.stage='off';this.abort.abort();cancelAnimationFrame(this.raf);this.clearRepeat()
    this.audio.dispose()
    if(!reuseAudio)void this.audioContext?.close().catch(()=>{})
    this.world?.dispose();this.game.replaceChildren()
  }
}
