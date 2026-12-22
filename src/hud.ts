import type {CameraType} from './game.ts'
import {icon,action,badge,escape,basis,$,all,prefs,identityNotice,operatorLabel,type Icon} from './ui.ts'
import {displayCode} from './identity.ts'
import {isEnglish,lineName,modelName,stationName,tr} from './i18n.ts'
import {type Simulation,type Phase,notchLabel} from './simulation.ts'
import type {ForwardProfile,GradeType} from './grade.ts'
import {clamp,isLoopLine,jst,km} from './lines.ts'
import {TIME_PRESETS,WEATHER_PRESETS} from './scene/timeofday.ts'
import {BGM_LABELS,type BgmKey} from './soundtrack.ts'
import {formatNpcPrompt,getNpcSpec,QUEST_ITEMS,STAMP_ICON_PATH,STAMP_STATIONS,type NpcSpec,type QuestProgressStore} from './npcs.ts'
import {MiniMap} from './minimap.ts'
import {getStationMeta,levelLabel,TRANSFER_COLORS,transferLabel,transferShort} from './station-meta.ts'

export const views:[CameraType,string,string,Icon][]=[
  ['cab','운전실','Cab','Gauge'],['passenger','객실','Interior','Armchair'],['window','창가','Window','Eye'],
  ['exterior','외부','Exterior','TrainFront'],['front','전방','Front','Route']
]
function verticalProfile(sim:Simulation){
  const c=sim.course
  const begin=sim.calls[0].d
  const total=Math.max(.01,sim.final.d-begin)
  const data=Array.from({length:181},(_,i)=>c.frame(begin+total*i/180).y)
  const lo=Math.min(...data)-2,hi=Math.max(...data)+2
  const x=(d:number)=>4+312*clamp((d-begin)/total,0,1)
  const y=(m:number)=>46-41*(m-lo)/(hi-lo)
  const trace=data.map((z,i)=>(i?'L':'M')+(4+i/180*312).toFixed(2)+' '+y(z).toFixed(2)).join('')
  const grade=c.grade(sim.position)*1000
  const current=c.frame(sim.position).y
  const dots=sim.calls.map(p=>'<circle cx="'+x(p.d)+'" cy="'+y(c.frame(p.d).y)+'" r="2.3" fill="#fff"/>').join('')
  return '<div class="profile"><div><b>'+tr('운행 구간 고저차','Elevation profile')+'</b><span>'+tr('추정 구배','Est. grade')+' '+(grade>0?'+':'')+grade.toFixed(1)+'‰</span></div>'+
    '<svg viewBox="0 0 320 53" role="img" aria-label="'+tr('역 고도와 구배 프로파일','Station elevations and grade.')+'">'+
    '<path d="'+trace+'L316 53H4Z" fill="var(--route)" opacity=".13"/>'+
    '<path d="'+trace+'" stroke="var(--route)" stroke-width="1.8" stroke-linejoin="round" fill="none"/>'+dots+
    '<circle cx="'+x(sim.position)+'" cy="'+y(current)+'" r="4.25" fill="#0d1620" stroke="var(--route)" stroke-width="2.5"/></svg>'+
    '<div><small>'+escape(stationName(sim.calls[0].stop))+'</small><small>'+tr('고저차 강조 · 개략','Approximate · vertical scale exaggerated')+'</small><small>'+escape(stationName(sim.final.stop))+'</small></div></div>'
}
const act=(id:string,title:string,ic:Icon,cls='')=>`<button class="ib ${cls}" data-act="${id}" title="${title}" aria-label="${title}">${icon(ic,19)}</button>`
const labels:Record<Phase,[string,string]>={
  open:['출입문 열림','Doors open'],closing:['출입문 닫힘 중','Doors closing'],closed:['출발 준비 완료','Ready to depart'],
  driving:['운행 중','In motion'],stopped:['정차','Stopped'],opening:['출입문 열림 중','Doors opening'],
  missed:['정지 위치 초과','Overshot stop'],end:['순환 종점','Last stop']
}
const gauge=`<svg class="speed-scale" viewBox="0 0 164 110" aria-hidden="true">
  <path id="gauge-bg" d="M 17,102 A 69,69 0 1 1 147,102" pathLength="100"/>
  <path id="gauge-fill" d="M 17,102 A 69,69 0 1 1 147,102" pathLength="100"/>
  ${Array.from({length:31},(_,i)=>{
    const a=(-200.17+220.34*i/30)*Math.PI/180,x=Math.cos(a),y=Math.sin(a),r=60-(i%5===0?6:2)
    return `<path d="M ${82+x*r} ${79+y*r} L${82+x*60} ${79+y*60}" stroke="${i%5===0?'#c0c9d1':'#758394'}" stroke-width="1.5"/>`
  }).join('')}
  </svg>`
function formatGradePermille(g:number){
  const rounded=Math.abs(g)<0.5?0:Math.round(g)
  return (rounded>0?'+':'')+rounded+'‰'
}
function gradeTypeLabel(t:GradeType){
  return t==='UPHILL'?'UPHILL':t==='DOWNHILL'?'DOWNHILL':'LEVEL'
}
function gradeStrokeColor(t:GradeType){
  return t==='UPHILL'?'#ffb85c':t==='DOWNHILL'?'#66c7ff':'#7e97b0'
}
function renderForwardProfileSvg(profile:ForwardProfile){
  const pts=profile.points
  if(pts.length<2)return ''
  const w=212,h=42,padL=10,padR=8,padT=11,padB=9
  const plotW=w-padL-padR,plotH=h-padT-padB
  let minY=0,maxY=0
  for(const p of pts){
    if(p.relElevation<minY)minY=p.relElevation
    if(p.relElevation>maxY)maxY=p.relElevation
  }
  const span=Math.max(8,maxY-minY)
  const mid=(maxY+minY)/2
  const lo=mid-span*0.6,hi=mid+span*0.6
  const sx=(offset:number)=>padL+(offset/profile.horizon)*plotW
  const sy=(rel:number)=>padT+plotH*(1-(rel-lo)/(hi-lo))

  // Zero-level reference line from current train altitude
  const y0=sy(0).toFixed(1)
  let segPaths=''
  for(let i=0;i<pts.length-1;i++){
    const a=pts[i],b=pts[i+1]
    const col=gradeStrokeColor(b.type!=='LEVEL'?b.type:a.type)
    segPaths+=`<line x1="${sx(a.offset).toFixed(1)}" y1="${sy(a.relElevation).toFixed(1)}" x2="${sx(b.offset).toFixed(1)}" y2="${sy(b.relElevation).toFixed(1)}" stroke="${col}" stroke-width="2" stroke-linecap="round"/>`
  }
  // Markers at grade change points (show up to 3 labels without overlap)
  let markersSvg=''
  let lastLabelX=-99
  for(const m of profile.markers){
    const mx=sx(m.offset)
    const my=sy(m.relElevation)
    const col=gradeStrokeColor(m.type)
    markersSvg+=`<line x1="${mx.toFixed(1)}" y1="${padT-2}" x2="${mx.toFixed(1)}" y2="${h-padB+2}" stroke="${col}" stroke-opacity="0.35" stroke-dasharray="2 2" stroke-width="1"/>`
    markersSvg+=`<circle cx="${mx.toFixed(1)}" cy="${my.toFixed(1)}" r="2.2" fill="${col}"/>`
    if(mx-lastLabelX>=34&&mx<w-16){
      const lbl=formatGradePermille(m.gradientPermille)
      const ly=my>h*0.5?Math.max(9,my-6):Math.min(h-2,my+10)
      markersSvg+=`<text x="${mx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" fill="${col}" font-size="8.5" font-weight="700">${lbl}</text>`
      lastLabelX=mx
    }
  }
  return `<line x1="${padL}" y1="${y0}" x2="${w-padR}" y2="${y0}" stroke="#ffffff1f" stroke-dasharray="2 3" stroke-width="1"/>`+
    segPaths+markersSvg+
    `<circle cx="${padL}" cy="${y0}" r="3.4" fill="#0d141d" stroke="#58e0a8" stroke-width="2"/>`
}
function gradeCardHTML(){
  return `<div id="grade-card" class="grade-card glass" data-grade="level">
      <div class="grade-head">
        <span class="grade-title">GRADE</span>
        <span id="grade-reliability" class="grade-rel">EST</span>
      </div>
      <div class="grade-main">
        <strong id="grade-value">0‰</strong>
        <span id="grade-dir">LEVEL</span>
      </div>
      <div id="grade-next" class="grade-next"></div>
      <div class="grade-profile-wrap">
        <svg id="grade-profile-svg" class="grade-profile-svg" viewBox="0 0 212 42" role="img" aria-label="${tr('전방 선로 구배 프로파일','Forward track grade profile')}"></svg>
        <div class="grade-axis"><span>0</span><span>600m</span><span>1.2km</span></div>
      </div>
    </div>`
}
function comfortBarHTML(){
  return `<div id="comfort-card" class="comfort-card glass" aria-label="${tr('구간 승차감','Ride comfort')}">
      <div class="comfort-head">
        <span>${tr('승차감','COMFORT')}</span>
        <strong id="comfort-val">100%</strong>
      </div>
      <div class="comfort-track"><i id="comfort-fill" style="width:100%"></i></div>
    </div>`
}
function gaugeHTML(){
  return `<div class="drive-left">${comfortBarHTML()}${gradeCardHTML()}<div class="speedo glass">
      <div class="dial">${gauge}<div><strong id="kmh">0</strong><small>km/h</small></div></div>
      <div class="drive-metrics">
        <div class="speed-limit" title="${tr('제한 속도 (km/h)','Speed limit (km/h)')}"><span id="limit">80</span></div>
        <div class="notch"><b id="notch">N</b><span id="brake-kind">${tr('타력','Coast')}</span></div>
      </div>
      <div id="guidance"><span>${tr('권장','Target')} <b id="ideal"></b> km/h</span><span id="braking" title="${tr('제동 거리','Braking distance')}"></span></div>
    </div></div>`
}
export class Hud {
  root:HTMLElement
  private sim:Simulation
  private clock=0
  private prev=''
  private text=new Map<string,HTMLElement>()
  private rail!:HTMLElement
  private arc!:SVGElement
  private questOpen=false
  private activeDialogNpc:NpcSpec|null=null
  private lastQuestSig=''
  private lastNpcPrompt=''
  private lastBgmSig=''
  private lastProfilePos=-9999
  private stamp=0
  private minimap?:MiniMap
  private minimapCollapsed=false
  hidden=false
  constructor(game:HTMLElement,sim:Simulation,start:number){
    this.root=game;this.sim=sim;this.clock=start
    const line=sim.course.line
    game.style.setProperty('--route',line.color)
    game.innerHTML=`
      <canvas id="view"></canvas>
      <div id="heads-up"></div>
      <button id="capture-credit" type="button" class="capture-credit" data-act="hide"></button>
      <button data-act="hide" id="hud-return" hidden>${icon('Eye',18)}</button>
      <div id="pause-layer" hidden></div>
      <div id="route-layer" hidden></div>`
    this.refreshLanguage()
  }
  // Only the HUD controls are rebuilt. Keep the canvas, the delegated game
  // listeners and the player's current view in place while the map is open.
  refreshLanguage(){
    const game=this.root
    const scoreVisible=$('#leg-score',game)?.hidden===false
    this.text.clear()
    this.lastBgmSig=''
    this.lastProfilePos=-9999
    // Closed menus are rendered on demand. Discard labels from the last visit.
    for(const layer of all('#pause-layer[hidden],#route-layer[hidden]',game))layer.replaceChildren()
    $('#view',game).setAttribute('aria-label',tr('서울 지하철 2호선 3D 시뮬레이터','Seoul Line 2 3D subway simulator'))
    const credit=$('#capture-credit',game)
    credit.textContent=tr('SEOUL LINE 2','SEOUL LINE 2')
    credit.setAttribute('aria-label',tr('HUD 표시','Show HUD'))
    $('#hud-return',game).setAttribute('aria-label',tr('HUD 표시','Show HUD'))
    $('#heads-up',game).innerHTML=`
        <div class="game-top">
          <div class="trip-context">
          <button class="trip glass" data-act="line" title="${tr('전체 노선도 및 현재 위치 (L)','Stops and current position (L)')}">
            <div class="trip-title"></div>
            <div class="next-stop"><span id="when">${tr('다음 역','Next')}</span><b id="next-name"></b><small id="next-id"></small><em id="meters"></em></div>
            <div class="trip-timing"><span>${tr('예정','ETA')} <time id="eta-time">--:--</time></span><em id="sched-margin" class="ontime">${tr('정시','On time')}</em></div>
            <div id="journey-progress"><i></i></div>
          </button>
          <div class="identity-notice hud-identity"><span id="hud-operator"></span>${identityNotice()}</div>
          <div id="mini-map" class="mini-map glass${this.minimapCollapsed?' collapsed':''}">
            <button type="button" class="mini-map-btn" data-act="chart" title="${tr('전체 노선 지도 열기 (G)','Open full route map (G)')}" aria-label="${tr('전체 노선 지도 열기','Open full route map')}">
              <canvas id="mini-chart" aria-hidden="true"></canvas>
              <span class="mini-north">N</span>
              <small class="mini-attr">© OSM</small>
              <span class="mini-expand-ico">${icon('Maximize',13)}</span>
            </button>
            <button type="button" id="mini-fold" class="mini-fold" data-act="minimap-fold" title="${this.minimapCollapsed?tr('미니맵 펼치기','Expand minimap'):tr('미니맵 접기','Collapse minimap')}" aria-expanded="${!this.minimapCollapsed}">
              ${icon(this.minimapCollapsed?'MapIcon':'ChevronUp',14)}
              <span>${tr('미니맵','Map')}</span>
            </button>
          </div>
          </div>
          <div class="right-tools">
            <div class="glass game-buttons">
              <time id="watch"></time>
              <button id="time-rate" class="ib" data-act="speed" title="${tr('배속 전환 (T)','Simulation speed (T)')}">1×</button>
              ${act('pause',tr('일시정지 (P)','Pause (P)'),'Pause')}${action('sound','Volume2',tr('사운드 (M)','Toggle sound (M)'),18,'sound')}
              ${act('hide',tr('HUD 숨기기/보기 (H)','Toggle HUD (H)'),'EyeOff')}
              ${act('pause',tr('메뉴 (Esc)','Menu (Esc)'),'Settings','game-settings')}
              ${act('chart',tr('노선 맵에서 위치 보기 (G)','Show position on map (G)'),'MapIcon')}
            </div>
            <div class="glass env-buttons">
              <button id="btn-time" type="button" data-act="cycle-time" title="${tr('시간대 변경 (O)','Change time of day (O)')}">${icon('Sun',15)}<span id="time-label"></span></button>
              <button id="btn-weather" type="button" data-act="cycle-weather" title="${tr('날씨 변경 (K)','Change weather (K)')}">${icon('Cloud',15)}<span id="weather-label"></span></button>
            </div>
            <div id="state-pill" class="glass"><i></i><span></span></div>
            <div id="in-car" class="glass" hidden>
              ${act('prev-car',tr('앞 호차','Previous car'),'ChevronLeft')}
              <span id="car-id"></span>
              ${act('next-car',tr('뒤 호차','Next car'),'ChevronRight')}
              <button data-act="seat" id="sit">${tr('앉기','Sit')}</button>
            </div>
            <div id="quest-panel" class="quest-panel glass">
              <button type="button" class="quest-toggle" data-act="quest-toggle" aria-expanded="false">
                <img class="quest-stamp-ico" src="${STAMP_ICON_PATH}" alt="" width="18" height="18">
                <span id="quest-summary"></span>
                <span id="quest-dot" class="quest-dot" hidden></span>
                ${icon('ChevronDown',14)}
              </button>
              <div id="quest-drawer" class="quest-drawer" hidden></div>
            </div>
            <div id="bgm-widget" class="bgm-widget glass" aria-label="${tr('배경음악','Background music')}">
              <span class="bgm-ico">${icon('Music',14)}</span>
              <span id="bgm-title" class="bgm-title">${tr('배경음악','BGM')}</span>
              <div class="bgm-ctrls">
                <button type="button" class="ib" data-act="bgm-prev" title="${tr('이전 곡','Previous track')}" aria-label="${tr('이전 곡','Previous track')}">${icon('ChevronLeft',15)}</button>
                <button type="button" class="ib" id="bgm-toggle" data-act="bgm-toggle" title="${tr('배경음악 재생/일시정지','Play/Pause BGM')}" aria-label="${tr('배경음악 재생/일시정지','Play/Pause BGM')}">${icon('Play',14)}</button>
                <button type="button" class="ib" data-act="bgm-next" title="${tr('다음 곡','Next track')}" aria-label="${tr('다음 곡','Next track')}">${icon('ChevronRight',15)}</button>
              </div>
            </div>
          </div>
        </div>
        <div id="stop-indicator" class="stop-indicator" hidden>
          <div class="stop-lamp"></div>
          <div class="stop-readout"><strong id="stop-cm">500</strong><small>cm</small></div>
          <div class="stop-scale">
            <span class="stop-zone"></span>
            <i id="stop-pin" class="stop-pin"></i>
          </div>
          <div id="stop-tag" class="stop-tag"></div>
        </div>
        <div class="drive-bottom">
          ${gaugeHTML()}
          <div class="views-and-action">
            <div id="npc-dialog" class="npc-dialog glass" hidden></div>
            <button id="npc-prompt" class="door-prompt npc-prompt glass" type="button" data-act="npc-talk" hidden></button>
            <button id="door-prompt" class="door-prompt glass" type="button" data-act="board-toggle" hidden></button>
            <div id="hint" class="glass"></div>
            <div class="glass views">${views.map(([key,ko,en,ic],i)=>
              `<button type="button" data-view="${key}" aria-label="${tr(ko+' 시점',en+' view')}" title="${tr(ko+' ('+(i+1)+')',en+' ('+(i+1)+')')}">${icon(ic,17)}<span>${tr(ko,en)}</span></button>`
            ).join('')}</div>
          </div>
          <div class="console glass">
            <button id="mode-swap" data-act="swap" title="${tr('자동/수동 운전 전환 (C)','Switch between Ride and Drive (C)')}"></button>
            <div id="driver">
              <button class="key-action" data-act="door" id="door"></button>
              <div class="keys-drive">
                <button data-act="brake" title="${tr('제동 (↓ / S)','Brake (↓ / S)')}" aria-label="${tr('제동','Brake')}">${icon('ChevronsDown',19)}<span>${tr('제동','Brake')}</span></button>
                <button data-act="neutral" title="${tr('타력 (N)','Coast (N)')}" aria-label="${tr('타력','Coast')}">N</button>
                <button data-act="power" title="${tr('가속 (↑ / W)','Power (↑ / W)')}" aria-label="${tr('가속','Power')}">${icon('ChevronsUp',19)}<span>${tr('가속','Power')}</span></button>
              </div>
              <div class="grid-n"><button data-act="emergency" title="${tr('비상 제동 (B)','Emergency brake (B)')}">${tr('비상','Emergency')}</button><button data-act="assist" id="assist">${tr('제동 보조','Brake assist')}</button></div>
            </div>
            <button id="ride-info" data-act="line" title="${tr('전체 노선도 및 진행 상태 (L)','Stops and current position (L)')}"></button>
            <button id="follow" data-act="follow" title="${tr('실시간 위치 추적','Toggle live position updates')}" hidden></button>
          </div>
        </div>
        <div id="vjoy" class="vjoy glass" aria-label="${tr('가상 조이스틱','Virtual joystick')}">
          <div class="vjoy-ring"></div>
          <div class="vjoy-knob"></div>
          <span id="vjoy-label">${tr('시점','Look')}</span>
        </div>
        <button id="door-cam" type="button" class="door-cam" data-act="door-cam" hidden title="${tr('객실 시점으로 크게 보기','Switch to cabin view')}">
          <span class="door-cam-tag">${tr('객실','CABIN')} <b>CAM</b></span>
          <span class="door-cam-side" id="door-cam-side"></span>
        </button>
        <div id="leg-score" class="glass" hidden></div>`
    this.rail=$('#journey-progress i',game)
    this.arc=game.querySelector<SVGElement>('#gauge-fill')!
    const miniCanvas=game.querySelector<HTMLCanvasElement>('#mini-chart')
    if(miniCanvas){
      if(!this.minimap)this.minimap=new MiniMap(miniCanvas,this.sim.course.line)
      else this.minimap.rebind(miniCanvas)
      this.minimap.collapsed=this.minimapCollapsed
    }
    this.identity()
    this.mode()
    if(scoreVisible)this.showScore()
  }
  private identity(){
    const sim=this.sim,line=sim.course.line
    const dest=escape(stationName(sim.final.stop))
    const dirStr=isLoopLine(line.code)
      ?(sim.course.dir===1?tr('내선순환','Inner Loop'):tr('외선순환','Outer Loop'))
      :tr(dest+'행','For '+dest)
    $('.trip-title',this.root).innerHTML=`${badge(line,line.code)}<span class="trip-name">${escape(lineName(line.code))}</span>
      <span class="trip-dest">${isLoopLine(line.code)?dirStr+' · '+dest:dirStr}</span>${icon('ChevronDown',16)}`
    $('#hud-operator',this.root).innerHTML=operatorLabel(line.code)
    this.put('next-id',displayCode((sim.stopped?sim.current:sim.target).stop.code))
  }
  private put(id:string,value:string){
    let el=this.text.get(id);if(!el){el=$('#'+id,this.root);this.text.set(id,el)}
    if(el.textContent!==value)el.textContent=value
  }
  mode(){
    const sim=this.sim,ride=sim.mode==='ride'
    this.root.dataset.mode=sim.mode
    $('#mode-swap').innerHTML=`${icon(ride?'Armchair':'Gauge',17)}<span>${ride?tr('자동 운행','Auto Ride'):tr('수동 운전','Manual Drive')}</span><b>${ride?tr('직접 운전','Drive'):tr('자동 운행','Auto')}</b>${icon('ArrowRight',14)}`
    $('#driver').hidden=ride
    $('#ride-info').hidden=!ride
    $('#follow').hidden=!ride||sim.plan.train?.basis!=='live'
    this.prev=''
  }
  view(key:CameraType,car=0,sitting=false,onPlatform=false){
    all('[data-view]',this.root).forEach(b=>b.setAttribute('aria-pressed',String(!onPlatform&&b.dataset.view===key)))
    $('#in-car').hidden=onPlatform||(key!=='passenger'&&key!=='window')
    const joyLabel=$('#vjoy-label',this.root)
    if(joyLabel)joyLabel.textContent=onPlatform||key==='passenger'||key==='window'||(key==='cab'&&this.sim.mode==='ride')?tr('이동','Move'):tr('시점','Look')
    this.put('car-id',tr((car+1)+'호차','Car '+(car+1)))
    this.put('sit',sitting?tr('서기','Stand'):tr('앉기','Sit'))
    $<HTMLButtonElement>('[data-act=prev-car]').disabled=car<=0
    $<HTMLButtonElement>('[data-act=next-car]').disabled=car>=this.sim.course.line.train.count-1
  }
  doorPrompt(
    action:{kind:'alight'|'board'|'enter-cab'|'enter-cabin';carIndex:number;stationName:string}|null,
    onPlatform=false,
    pStatus:{state:'at-station'|'closing'|'departing'|'waiting'|'approaching';seconds:number;warning:boolean}|null=null,
  ){
    const btn=this.root.querySelector<HTMLButtonElement>('#door-prompt')
    if(!btn)return
    btn.classList.remove('passive','warn','danger')
    if(action){
      const sec=pStatus?.state==='at-station'&&pStatus.seconds>0?pStatus.seconds:0
      const base=action.kind==='alight'
        ?tr('열린 문으로 걸어 나가 승강장 하차','Walk out through open door to alight')
        :action.kind==='board'
          ?tr((action.carIndex+1)+'호차 문으로 걸어 들어가 탑승','Walk into Car '+(action.carIndex+1)+' to board')
          :action.kind==='enter-cab'
            ?tr('운전실로 들어가기 · 걸어가거나 클릭','Enter driver’s cab · Walk in or tap')
            :this.sim.mode==='ride'
              ?tr('객실(1호차)로 나가기 · 걸어가거나 클릭','Enter Car 1 cabin · Walk out or tap')
              :tr('객실(1호차)로 나가기 · 클릭 또는 E','Enter Car 1 cabin · Tap or press E')
      const suffix=action.kind==='board'&&sec>0
        ?(pStatus?.warning?tr(` · 곧 출발 (${sec}초)`,` · Departing (${sec}s)`):tr(` · 출발 ${sec}초`,` · ${sec}s`))
        :''
      const label=base+suffix
      const key=`${action.kind}:${action.carIndex}:${sec}:${pStatus?.warning?1:0}`
      btn.hidden=false
      if(action.kind==='board'&&pStatus?.warning)btn.classList.add('warn')
      if(btn.dataset.prompt!==key){
        btn.innerHTML=`<span>${escape(label)}</span>`
        btn.dataset.prompt=key
      }
      return
    }
    if(onPlatform&&pStatus){
      let msg=''
      if(pStatus.state==='closing'){
        msg=tr('출입문이 닫히고 있습니다 · 탑승 불가','Doors closing · Cannot board')
        btn.classList.add('passive','danger')
      }else if(pStatus.state==='departing'){
        msg=tr('열차가 출발했습니다 · 다음 열차를 기다리거나 시점(1-5)으로 복귀','Train departed · Wait for next train or press 1-5')
        btn.classList.add('passive')
      }else if(pStatus.state==='waiting'){
        msg=tr(`다음 열차 진입까지 약 ${pStatus.seconds}초 · 승강장 자유 이동`,`Next train in ~${pStatus.seconds}s · Free to walk`)
        btn.classList.add('passive')
      }else if(pStatus.state==='approaching'){
        msg=tr(`다음 열차가 진입하고 있습니다 (약 ${pStatus.seconds}초)`,`Next train approaching (~${pStatus.seconds}s)`)
        btn.classList.add('passive','warn')
      }else if(pStatus.warning){
        msg=tr(`열차가 곧 출발합니다 (${pStatus.seconds}초) · 열린 문으로 탑승`,`Departing soon (${pStatus.seconds}s) · Walk into open door`)
        btn.classList.add('passive','warn')
      }else{
        msg=tr(`승강장 이동 중 · 출발까지 ${pStatus.seconds}초 (열린 문으로 탑승)`,`On platform · ${pStatus.seconds}s to departure (walk into door to board)`)
        btn.classList.add('passive')
      }
      btn.hidden=false
      if(btn.dataset.prompt!==msg){
        btn.innerHTML=`<span>${escape(msg)}</span>`
        btn.dataset.prompt=msg
      }
      return
    }
    btn.hidden=true
    btn.dataset.prompt=''
  }
  toggleQuestPanel(store:QuestProgressStore){
    this.questOpen=!this.questOpen
    this.lastQuestSig=''
    this.updateQuest(store)
  }
  updateQuest(store:QuestProgressStore,force=false){
    const q=store.activeQuest
    const waitTenths=q?Math.floor(q.platformWaitSec*2):0
    const sig=`${this.questOpen?1:0}|${store.stamps.size}|${store.items.size}|${q?.npcId??''}|${waitTenths}|${q?.stayedOnTrain?1:0}`
    if(!force&&sig===this.lastQuestSig)return
    this.lastQuestSig=sig
    const summary=this.root.querySelector<HTMLElement>('#quest-summary')
    const dot=this.root.querySelector<HTMLElement>('#quest-dot')
    const toggle=this.root.querySelector<HTMLButtonElement>('.quest-toggle')
    const drawer=this.root.querySelector<HTMLElement>('#quest-drawer')
    if(!summary||!drawer||!toggle)return
    summary.textContent=tr(`스탬프 ${store.stamps.size}/${STAMP_STATIONS.length} · 아이템 ${store.items.size}/3`,`Stamps ${store.stamps.size}/${STAMP_STATIONS.length} · Items ${store.items.size}/3`)
    if(dot)dot.hidden=!q
    toggle.setAttribute('aria-expanded',String(this.questOpen))
    drawer.hidden=!this.questOpen
    if(!this.questOpen)return

    let questHtml=''
    if(q){
      const npc=getNpcSpec(q.npcId)
      const reward=QUEST_ITEMS[npc.rewardItem]
      let progressText=''
      if(q.npcId==='peddler'){
        progressText=q.platformWaitSec>0
          ?tr(`승강장 대기 중 (${Math.min(3,q.platformWaitSec).toFixed(1)} / 3.0초)`,`Waiting on platform (${Math.min(3,q.platformWaitSec).toFixed(1)} / 3.0s)`)
          :tr('다음 역 승강장에 하차 후 3초 대기','Alight at next station & wait 3s')
      }else if(q.npcId==='preacher'){
        progressText=q.stayedOnTrain
          ?tr('성수역 도착까지 열차 탑승 유지 중','Staying aboard until Seongsu')
          :tr('하차하여 진행 초기화됨 · 포기 후 재수락','Alighted early · Cancel to retry')
      }else{
        progressText=tr('강남역 도착 시 승강장으로 하차','Alight onto Gangnam platform')
      }
      questHtml=`<div class="quest-active">
        <div class="quest-active-head">
          <strong>${escape(tr(npc.nameKo+' 의뢰',npc.nameEn+' Quest'))}</strong>
          <button type="button" class="quest-cancel" data-act="quest-cancel">${tr('포기','Cancel')}</button>
        </div>
        <p>${escape(tr(npc.objectiveKo,npc.objectiveEn))}</p>
        <div class="quest-active-meta">
          <span>${escape(progressText)}</span>
          <span class="quest-reward-chip"><img src="${reward.icon}" alt="" width="16" height="16">${escape(tr(reward.nameKo,reward.nameEn))}</span>
        </div>
      </div>`
    }else{
      questHtml=`<div class="quest-empty">${tr('1호차 객실의 승객 NPC에게 다가가 E 또는 클릭으로 의뢰를 받을 수 있습니다.','Walk near NPCs in Car 1 and press E or tap to accept a quest.')}</div>`
    }

    const stampsHtml=STAMP_STATIONS.map(st=>{
      const got=store.stamps.has(st.id)
      return `<div class="stamp-cell${got?' got':''}" title="${escape(tr(st.nameKo+'역 하차 스탬프',st.nameEn+' alight stamp'))}">
        <img src="${STAMP_ICON_PATH}" alt="" width="24" height="24">
        <span>${escape(tr(st.nameKo,st.nameEn))}</span>
      </div>`
    }).join('')

    const itemsHtml=(Object.values(QUEST_ITEMS)).map(it=>{
      const got=store.items.has(it.id)
      return `<div class="item-cell${got?' got':''}" title="${escape(tr(it.descKo,it.descEn))}">
        <img src="${it.icon}" alt="" width="34" height="34">
        <span>${escape(got?tr(it.nameKo,it.nameEn):'???')}</span>
      </div>`
    }).join('')

    drawer.innerHTML=`
      <div class="quest-sec-title">${tr('진행 중인 의뢰','Active Quest')}</div>
      ${questHtml}
      <div class="quest-sec-title">${tr('주요 역 스탬프 투어','Station Stamp Tour')} <b>${store.stamps.size}/${STAMP_STATIONS.length}</b></div>
      <div class="stamp-grid">${stampsHtml}</div>
      <div class="quest-sec-title">${tr('수집 아이템','Collected Items')} <b>${store.items.size}/3</b></div>
      <div class="item-grid">${itemsHtml}</div>`
  }
  npcPrompt(npc:NpcSpec|null,store:QuestProgressStore){
    const btn=this.root.querySelector<HTMLButtonElement>('#npc-prompt')
    if(!btn)return
    if(!npc||this.activeDialogNpc){
      if(!btn.hidden){btn.hidden=true;this.lastNpcPrompt=''}
      return
    }
    const text=formatNpcPrompt(npc,store)
    btn.hidden=false
    if(text!==this.lastNpcPrompt){
      this.lastNpcPrompt=text
      btn.innerHTML=`<kbd>E</kbd><span>${escape(text)}</span>`
    }
  }
  showNpcDialog(npc:NpcSpec|null,store:QuestProgressStore){
    this.activeDialogNpc=npc
    const box=this.root.querySelector<HTMLElement>('#npc-dialog')
    if(!box)return
    if(!npc){
      box.hidden=true
      box.innerHTML=''
      return
    }
    const done=store.isCompleted(npc.id)
    const active=store.activeQuest?.npcId===npc.id
    const busy=Boolean(store.activeQuest&&store.activeQuest.npcId!==npc.id)
    const reward=QUEST_ITEMS[npc.rewardItem]
    const actionBtn=done
      ?`<span class="npc-status done">${tr('의뢰 완료됨','Completed')}</span>`
      :active
        ?`<span class="npc-status active">${tr('진행 중','In Progress')}</span>`
        :busy
          ?`<span class="npc-status busy">${tr('다른 의뢰 진행 중','Another quest active')}</span>`
          :`<button type="button" class="npc-btn accept" data-act="npc-accept" data-npc="${npc.id}">${tr('의뢰 수락','Accept Quest')}</button>`
    box.innerHTML=`
      <div class="npc-dialog-head">
        <div>
          <strong>${escape(tr(npc.nameKo,npc.nameEn))}</strong>
          <small>${escape(tr(npc.hintKo,npc.hintEn))}</small>
        </div>
        <button type="button" class="npc-close" data-act="npc-close" aria-label="${tr('닫기','Close')}">✕</button>
      </div>
      <p class="npc-quote">“${escape(done?tr(npc.doneDialogueKo,npc.doneDialogueEn):tr(npc.dialogueKo,npc.dialogueEn))}”</p>
      <div class="npc-meta">
        <div><span>${tr('조건','Goal')}</span><b>${escape(tr(npc.objectiveKo,npc.objectiveEn))}</b></div>
        <div class="npc-reward"><img src="${reward.icon}" alt="" width="28" height="28"><div><span>${tr('보상','Reward')}</span><b>${escape(tr(reward.nameKo,reward.nameEn))}</b></div></div>
      </div>
      <div class="npc-actions">
        ${actionBtn}
        <button type="button" class="npc-btn ghost" data-act="npc-close">${tr('닫기','Close')}</button>
      </div>`
    box.hidden=false
  }
  get dialogNpc(){return this.activeDialogNpc}
  updateBgm(track:BgmKey|null,playing:boolean,enabled:boolean){
    const sig=`${track ?? ''}:${playing?1:0}:${enabled?1:0}`
    if(sig===this.lastBgmSig)return
    this.lastBgmSig=sig
    const wrap=this.root.querySelector<HTMLElement>('#bgm-widget')
    if(!wrap)return
    const active=enabled&&playing
    wrap.classList.toggle('playing',active)
    wrap.classList.toggle('muted',!enabled)
    const titleEl=this.root.querySelector<HTMLElement>('#bgm-title')
    if(titleEl){
      const label=track?tr(BGM_LABELS[track][0],BGM_LABELS[track][1]):tr('배경음악','BGM')
      titleEl.textContent=enabled?label:tr('BGM 꺼짐','BGM Off')
      titleEl.title=label
    }
    const btn=this.root.querySelector<HTMLButtonElement>('#bgm-toggle')
    if(btn){
      btn.innerHTML=icon(enabled?'Pause':'Play',14)
      btn.setAttribute('aria-pressed',String(enabled))
    }
  }
  toggle(){
    this.hidden=!this.hidden
    $('#heads-up').hidden=this.hidden
    $('#hud-return').hidden=!this.hidden
  }
  toggleMinimap(){
    this.minimapCollapsed=!this.minimapCollapsed
    if(this.minimap){
      this.minimap.collapsed=this.minimapCollapsed
      if(!this.minimapCollapsed)this.minimap.reset()
    }
    const wrap=this.root.querySelector<HTMLElement>('#mini-map')
    const btn=this.root.querySelector<HTMLButtonElement>('#mini-fold')
    if(wrap)wrap.classList.toggle('collapsed',this.minimapCollapsed)
    if(btn){
      btn.setAttribute('aria-expanded',String(!this.minimapCollapsed))
      btn.title=this.minimapCollapsed?tr('미니맵 펼치기','Expand minimap'):tr('미니맵 접기','Collapse minimap')
      btn.innerHTML=`${icon(this.minimapCollapsed?'MapIcon':'ChevronUp',14)}<span>${tr('미니맵','Map')}</span>`
    }
    if(!this.minimapCollapsed)this.minimap?.draw(this.sim)
  }
  arrival(){
    if(this.sim.mode==='ride')return
    this.stamp=this.sim.elapsed
    this.showScore()
  }
  private showScore(){
    const r=this.sim.results.at(-1)
    if(!r)return
    const box=$('#leg-score')
    const label=escape(tr(r.name+'역 정차','Stopped at '+stationName(this.sim.current.stop)))
    const errText=r.corrected?tr('위치 수정','Adjusted'):(r.error>=0?'+':'')+r.error.toFixed(2)+' m'
    const streakHtml=r.streak>=2?`<em class="streak-tag">${tr('연속 정위치 ×'+r.streak,'Streak ×'+r.streak)} (+${r.streakBonus})</em>`:''
    const detail=r.corrected?'':`<small class="score-sub">${tr('정차','Stop')} ${r.precisionScore} · ${tr('승차감','Ride')} ${r.comfortScore} · ${tr('정시','Time')} ${r.punctualityScore}</small>`
    box.innerHTML=`<div><b>${label}</b>${detail}</div><span>${errText}</span>${streakHtml}<strong>${r.score} ${tr('점',r.score===1?'pt':'pts')}</strong>`
    box.hidden=false
  }
  update(rate:number){
    const sim=this.sim
    if(this.hidden)return
    const d=sim.remaining,v=sim.velocity,limit=sim.lineSpeed
    const stopped=sim.stopped
    const auto=sim.mode==='ride'
    const nearTerminus=sim.current.index===sim.final.index
    const current=sim.current.stop
    const target=nearTerminus?current:sim.target.stop
    const shown=stopped?current:target
    const when=nearTerminus?tr('종점','Last stop'):stopped?tr('정차 중','At'):d<160?tr('잠시 후','Arriving'):tr('다음 역','Next')
    this.put('when',when)
    this.put('next-name',stationName(shown))
    this.put('next-id',displayCode(shown.code))
    this.put('meters',nearTerminus?tr('도착','Arrived'):stopped?tr('다음 · ','Next · ')+stationName(target):km(Math.abs(d)))
    // Scheduled ETA and live punctuality margin
    const etaSec=stopped?sim.currentScheduledSec:sim.targetScheduledSec
    this.put('eta-time',etaSec>0?jst(this.clock+etaSec*1000).slice(0,8):'--:--')
    const delta=sim.scheduleDelta
    const marginEl=this.root.querySelector<HTMLElement>('#sched-margin')
    if(marginEl){
      const marginTxt=Math.abs(delta)<=3?tr('정시','On time'):delta>0?tr(`+${delta}초 지연`,`+${delta}s late`):tr(`${delta}초 빠름`,`${delta}s early`)
      if(marginEl.textContent!==marginTxt)marginEl.textContent=marginTxt
      marginEl.className=Math.abs(delta)<=3?'ontime':delta>0?'late':'early'
    }
    // Live passenger ride comfort bar
    const comfort=sim.comfort
    this.put('comfort-val',comfort+'%')
    const cFill=this.root.querySelector<HTMLElement>('#comfort-fill')
    if(cFill){
      cFill.style.width=comfort+'%'
      cFill.dataset.tier=comfort>=85?'good':comfort>=60?'mid':'low'
    }
    this.rail.style.width=(nearTerminus?100:sim.progress*100)+'%'
    this.minimap?.draw(sim)
    this.put('kmh',String(Math.round(v)))
    this.put('limit',String(limit))
    this.put('notch',sim.notch===-9&&isEnglish()?'EB':notchLabel(sim.notch))
    this.put('brake-kind',sim.notch===0?tr('타력','Coast'):sim.notch>0?tr('역행','Power'):tr('제동','Brake'))
    this.arc.style.strokeDasharray=(Math.min(1,v/Math.max(80,limit))*100)+' 100'
    this.root.classList.toggle('overspeed',sim.overLimit&&sim.phase==='driving')
    this.root.dataset.ctrl=sim.notch<0?'brake':sim.notch>0?'power':'coast'
    this.put('ideal',String(Math.round(sim.reference)))
    this.put('braking',tr('제동거리','Braking')+' '+Math.round(sim.brakingDistance)+' m')
    const gs=sim.gradeSample
    const gradeCard=this.root.querySelector<HTMLElement>('#grade-card')
    if(gradeCard){
      gradeCard.dataset.grade=gs.type.toLowerCase()
      this.put('grade-value',formatGradePermille(gs.gradientPermille))
      this.put('grade-dir',gradeTypeLabel(gs.type))
      this.put('grade-reliability',gs.reliability==='VERIFIED'?tr('실측','VER'):tr('추정','EST'))
      const nextText=gs.nextChange
        ?tr('다음 변화 · ','Next · ')+km(gs.nextChange.distance)+' → '+formatGradePermille(gs.nextChange.gradientPermille)+' '+gradeTypeLabel(gs.nextChange.type)
        :tr('전방 3km 구간 변화 없음','No grade change within 3 km')
      this.put('grade-next',nextText)
      if(Math.abs(sim.position-this.lastProfilePos)>=10){
        this.lastProfilePos=sim.position
        const svg=this.root.querySelector<SVGElement>('#grade-profile-svg')
        if(svg)svg.innerHTML=renderForwardProfileSvg(sim.course.forwardGradeProfile(sim.position,1200,48))
      }
    }
    this.put('time-rate',rate+'×')
    this.put('watch',jst(this.clock+sim.elapsed*1000))
    const tp=TIME_PRESETS.find(p=>p.id===prefs.light)??TIME_PRESETS[0]
    const wp=WEATHER_PRESETS.find(w=>w.id===prefs.weather)??WEATHER_PRESETS[0]
    this.put('time-label',tr(tp.ko,tp.en))
    this.put('weather-label',tr(wp.ko,wp.en))
    const state=$('#state-pill')
    const label=sim.phase==='driving'?
      (sim.autoBraking?tr('자동 제동','Auto braking'):auto?tr('자동 운행','Automatic'):tr('수동 운전','Manual')):tr(...labels[sim.phase])
    const side=sim.phase==='open'||sim.phase==='opening'?(sim.current.side>0?tr('오른쪽 문 · ',' · right'):tr('왼쪽 문 · ',' · left')):''
    $('span',state).textContent=isEnglish()?label+side:side+label
    state.classList.toggle('alarm',sim.phase==='missed'||sim.overLimit&&sim.phase==='driving')
    const refStation=sim.phase==='stopped'?sim.current:sim.target
    const stopDist=refStation.d-sim.position
    const stopEl=$('#stop-indicator')
    const showStop=(sim.phase==='driving'||sim.phase==='missed'||sim.phase==='stopped')&&stopDist<=6&&stopDist>=-6
    stopEl.hidden=!showStop
    if(showStop){
      const cm=Math.max(-500,Math.min(500,Math.round(stopDist*100)))
      const state=cm<-125?'over':cm<=125?'ok':stopDist>5?'far':'near'
      stopEl.dataset.state=state
      stopEl.dataset.side=refStation.side<0?'left':'right'
      this.put('stop-cm',String(cm))
      this.put('stop-tag',state==='ok'?tr('정위치','ON MARK'):state==='over'?tr('초과','OVERSHOT'):tr('정지선 접근','APPROACH'))
      const pct=((500-cm)/1000)*100
      $('#stop-pin').style.left=Math.max(0,Math.min(100,pct))+'%'
    }
    const ideal=Math.round(sim.reference)
    const brake=sim.phase==='driving'&&v>ideal+2&&!sim.driverAssist
    const cue=sim.phase==='missed'?tr('정지 위치를 수정해 주세요','Adjust your stopping position'):
      auto?'':sim.phase==='open'?tr('출입문을 닫고 출발 준비를 하세요','Close the doors to depart'):
      sim.phase==='closing'?tr('출입문이 닫힙니다','Doors closing'):sim.phase==='closed'?tr('가속(↑)으로 출발하세요','Apply power to depart'):
      sim.phase==='stopped'?tr('출입문을 여세요','Open the doors'):
      sim.phase==='driving'&&sim.speed<.035&&d<20?tr('정지선까지 '+d.toFixed(1)+' m',Math.abs(d).toFixed(1)+(d<0?' m past the stop marker':' m to the stop marker')):
      brake?tr('감속 필요 · 권장 '+ideal+' km/h','Brake to '+ideal+' km/h'):''
    const kbd=sim.phase==='open'||sim.phase==='stopped'?'Space':sim.phase==='closed'?'↑':brake?'↓':''
    const hint=$('#hint')
    hint.hidden=!cue
    if(cue&&hint.dataset.cue!==cue){
      hint.innerHTML=escape(cue)+(kbd?'<kbd>'+kbd+'</kbd>':'')
      hint.dataset.cue=cue
    }
    if(auto){
      const wait=Math.ceil(Math.max(0,sim.dwell)+4.5)
      const info=sim.phase==='open'&&!sim.following?tr('출발까지 '+wait+'초','Departs in '+wait+' s'):tr('전체 노선도 보기','View route')
      if(sim.plan.train?.basis==='live'){
        const follow=$('#follow')
        follow.setAttribute('aria-pressed',String(sim.followEnabled))
        follow.classList.toggle('following',sim.following)
        follow.textContent=sim.following?tr('● 실시간 연동 중','● Live position'):
          sim.followEnabled?tr('위치 확인 중','Awaiting live position'):tr('실시간 끄기','Live position off')
      }
      const el=$('#ride-info')
      if(el.dataset.cue!==info){
        el.dataset.cue=info
        el.innerHTML=icon('Route',15)+info+icon('ChevronRight',14)
      }
    }else{
      const correction=sim.phase==='missed'||(sim.phase==='driving'&&sim.speed<.025&&Math.abs(d)<20)
      const available=sim.phase==='closed'||sim.phase==='driving'
      const key=sim.phase+correction+sim.driverAssist+available
      if(key!==this.prev){
        this.prev=key
        const button=$<HTMLButtonElement>('#door')
        button.disabled=!correction&&!['open','closed','stopped'].includes(sim.phase)
        const label=correction?tr('정지 위치 수정','Adjust stop'):sim.phase==='open'?tr('출입문 닫기','Close doors'):sim.phase==='driving'?tr('출입문 잠금','Doors locked'):
          sim.phase==='closing'?tr('닫히는 중','Closing doors'):sim.phase==='opening'?tr('열리는 중','Opening doors'):tr('출입문 열기','Open doors')
        button.title=button.disabled?label:label+' (Space)'
        button.innerHTML=icon(correction?'RotateCcw':sim.phase==='open'?'DoorClosed':'DoorOpen',16)+label
        all<HTMLButtonElement>('.keys-drive button,[data-act=emergency]').forEach(b=>b.disabled=!available)
        $('#assist').setAttribute('aria-pressed',String(sim.driverAssist))
      }
    }
    if(sim.elapsed-this.stamp>5)$('#leg-score').hidden=true
  }
  updateDoorCam(camMode:CameraType,onPlatform:boolean){
    const el=this.root.querySelector<HTMLElement>('#door-cam')
    if(!el)return
    const show=!this.hidden&&!onPlatform&&(camMode==='cab'||camMode==='front')&&this.sim.stopped&&this.sim.doors>.02
    el.hidden=!show
    if(show){
      const sideEl=el.querySelector<HTMLElement>('#door-cam-side')
      const txt=this.sim.current.side>0?tr('오른쪽 문','Right doors'):tr('왼쪽 문','Left doors')
      if(sideEl&&sideEl.textContent!==txt)sideEl.textContent=txt
    }
  }
  route(){
    const sim=this.sim,l=sim.course.line,train=sim.plan.train
    const dirStr=sim.course.dir===1?tr('내선순환','Inner Loop'):tr('외선순환','Outer Loop')
    const source=train?tr(train.number+' 열차 ('+basis(train)+')','Train '+train.number+' ('+basis(train)+')'):dirStr
    const container=$('#route-layer')
    container.hidden=false
    container.innerHTML=`<article class="glass route-board">
      <header>${badge(l,l.code)}<b>${escape(lineName(l.code))} · ${escape(dirStr)}</b>${act('route-close',tr('닫기','Close'),'X')}</header>
      <p>${escape(modelName(l))} · ${l.train.count}${tr('량 편성 · ',' cars · ')}${escape(source)}</p>
      ${verticalProfile(sim)}
      <div class="call-list">${sim.calls.map(s=>{
        const state=s.index<sim.current.index?'past':s.index===sim.current.index?'now':s.index===sim.target.index?'next':''
        const meta=getStationMeta(s.stop.code)
        const kind=meta?levelLabel(meta.level,isEnglish()):s.outside?tr('지상','Surface'):tr('지하','Underground')
        const doorSide=s.side<0?tr('왼쪽 문','Left doors'):tr('오른쪽 문','Right doors')
        const chips=meta?.transfers.length?`<span class="call-transfers">${meta.transfers.map(t=>`<span class="transfer-chip" style="--tc:${TRANSFER_COLORS[t]||'#00A84D'}" title="${escape(transferLabel(t,isEnglish()))}">${escape(transferShort(t))}</span>`).join('')}</span>`:''
        return `<div class="call ${state}"><span><i></i></span><small>${displayCode(s.stop.code)}</small><b>${escape(stationName(s.stop))}</b>${chips}
          <em>${state==='now'?(sim.stopped?tr('정차 중','Stopped'):tr('출발','Departed'))+' · '+doorSide:state==='next'?tr('다음 역','Next stop')+' · '+doorSide:kind+' · '+(Math.abs(s.stop.d-sim.calls[0].stop.d)/1000).toFixed(1)+' km'}</em></div>`
      }).join('')}</div>
      <div class="route-footer"><span>${Math.round(sim.distanceTravelled).toLocaleString(tr('ko-KR','en-US'))} m ${tr('주행','traveled')}</span><button data-act="route-close">${tr('운행으로 돌아가기','Back to trip')} ${icon('ArrowRight',16)}</button></div>
      <div class="identity-notice menu-identity">${identityNotice()}</div>
    </article>`
    $('.call.now')?.scrollIntoView({block:'center'})
  }
  pause(end=false){
    const s=this.sim,line=s.course.line
    const layer=$('#pause-layer')
    const dest=stationName(s.final.stop)
    const summary=`${lineName(line.code)} · ${stationName(s.plan.line.stops[s.plan.start])} → ${dest}`
    layer.hidden=false
    const manual=s.results.filter(r=>!r.automatic)
    const average=manual.length?Math.round(manual.reduce((n,r)=>n+r.score,0)/manual.length):0
    layer.innerHTML=`<article class="glass menu-board">
       <div class="pause-title">${badge(line,line.code)}<div><h2>${end?escape(tr(dest+'역 도착 (순환 완주)','Arrived at '+dest)):tr('일시정지','Paused')}</h2><small>${escape(summary)}</small></div></div>
       <div class="resume-stats"><div><b>${(s.distanceTravelled/1000).toFixed(2)}</b> km<span>${tr('주행 거리','Distance')}</span></div>
         <div><b>${Math.floor(s.elapsed/60)}:${String(Math.floor(s.elapsed%60)).padStart(2,'0')}</b><span>${tr('경과 시간','Elapsed time')}</span></div>
         <div><b>${manual.length?average:s.results.length}</b> ${manual.length?tr('점',average===1?'pt':'pts'):tr('역','')}<span>${manual.length?tr('평균 정차 점수','Avg. stop score'):tr('정차 역 수','Stops made')}</span></div></div>
       ${end?`<button class="btn amber" data-act="turn">${icon('ArrowUpDown',18)}${tr('반대 순환 방향으로 출발','Start return loop')}</button>`:`<button class="btn amber" data-act="resume">${icon('Play',18)}${tr('운행 재개','Resume trip')}</button>`}
       <button class="btn light" data-act="restart">${icon('RotateCcw',17)}${tr('처음부터 다시','Restart trip')}</button>
       <button class="btn light" data-act="exit">${icon('MapIcon',17)}${tr('노선 맵으로 나가기','Back to route map')}</button>
       <div class="menu-tools">${act('help',tr('조작 방법','How to play'),'CircleHelp')}${act('settings',tr('설정','Settings'),'Settings')}${act('sound',tr('사운드','Toggle sound'),prefs.muted?'VolumeOff':'Volume2')}${act('full',tr('전체 화면','Toggle fullscreen'),'Fullscreen')}</div>
       ${end?'':`<aside id="pause-ad" class="pause-ad" aria-label="${tr('광고','Advertisement')}" hidden></aside>`}
       <div class="identity-notice menu-identity">${identityNotice()}</div>
    </article>`
  }
  pauseAdContainer(){
    return this.root.querySelector<HTMLElement>('#pause-ad')
  }
}
