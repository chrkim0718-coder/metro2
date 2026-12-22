import {branches,isLoopLine,routeName,jp,jst,terminal,type Network,type Journey,type Vehicle,type Feed,type Dir} from './lines.ts'
import {icon,$,action,badge,escape,dataBadge,rowText,jstatus,prefs,operatorLabel,type Preferences} from './ui.ts'
import {displayLine,displayCode} from './identity.ts'
import {tr,isEnglish,stationName,modelName,serviceType,statusMessage} from './i18n.ts'
import {TIME_PRESETS,WEATHER_PRESETS} from './scene/timeofday.ts'
import {CROWD_PRESETS} from './passengers/PassengerConfig.ts'
import type {PassengerStats} from './passengers/PassengerManager.ts'
import {getStationMeta,koreanInitials,levelLabel,TRANSFER_COLORS,transferLabel,transferShort} from './station-meta.ts'

const d=$<HTMLDialogElement>
export function modal(title:string,body:string,kind='',focus=true){
  const el=d('#modal')
  $('#dialog-title').textContent=title
  $('#dialog-content').innerHTML=body
  $('#dialog-content').scrollTop=0
  el.dataset.kind=kind
  if(!el.open)el.showModal()
  if(focus) $('button',el)?.focus({preventScroll:true})
}
export function lineList(net:Network,codes=branches,sel='',extra=false){
  const subtitles:Record<string,[string,string]>={
    L2:['을지로순환선 (43개 역 · 48.1 km · 10량)','Circle Line (43 stations · 48.1 km · 10 cars)'],
    L2S:['성수~신설동 (5개 역 · 5.4 km · 4량)','Seongsu–Sinseol-dong (5 stations · 5.4 km · 4 cars)'],
    L2J:['신도림~까치산 (5개 역 · 6.0 km · 6량)','Sindorim–Kkachisan (5 stations · 6.0 km · 6 cars)']
  }
  const block=(display:string[])=>display.map(code=>{
    const l=net[code],label=displayLine(code)
    const sub=subtitles[code]??['2호선','Line 2']
    const subtitle=extra?tr(label.en,label.name):tr(sub[0],sub[1])
    return `<button class="list-row" data-line="${code}">${badge(l,l.code)}
    <span class="value"><strong>${routeName(l)}</strong><small>${subtitle}</small></span>
    <span class="sub">${modelName(l)}</span>${code===sel?icon('Check',18):icon('ChevronRight',15)}</button>`
  }).join('')
  return operatorHeading('L2')+block(codes)
}
function operatorHeading(code:string){
  const label=displayLine(code)
  return `<h3 class="operator-heading">${operatorLabel(code)}<small>${tr(label.operatorEn,label.operator)}</small></h3>`
}
export function stationRows(net:Network,code:string,indices:number[],current=-1){
  const l=net[code]
  return indices.map(i=>{
    const st=l.stops[i]
    const loopEnd=isLoopLine(code)&&i===l.stops.length-1?`<em>${tr('순환 종점','Loop end')}</em>`:''
    const meta=getStationMeta(st.code)
    const chips=meta?.transfers.length?meta.transfers.map(t=>{
      const color=TRANSFER_COLORS[t]||'#00A84D'
      return `<span class="transfer-chip" style="--tc:${color}" title="${escape(transferLabel(t,isEnglish()))}">${escape(transferShort(t))}</span>`
    }).join(''):''
    const sub=meta?`${tr(st.en,st.name)} · ${levelLabel(meta.level,isEnglish())}`:tr(st.en,st.name)
    return `<button class="list-row station ${i===current?'here':''}" data-stop="${code},${i}">
    ${badge(l,st.code,'num')}<span class="value"><strong>${stationName(st)}${loopEnd}</strong><small lang="${tr('en','ko')}">${escape(sub)}</small></span>
    <span class="transfers">${chips}</span>
    ${i===current?icon('Check',18):icon('ChevronRight',15)}</button>`
  }).join('')
}

function searchKey(value:string){
  return jp(value).normalize('NFD').replace(/[\u0300-\u036f\u2011-\u2015−'’]/gu,'').normalize('NFC')
}
export function search(net:Network,_active:Journey){
  const title=tr('역 검색','Search stations')
  const hint=tr('역명 · 초성(ㄱㄴ) · 역 번호(201)','Station, initials, or code (201)')
  modal(title,`<div class="searchbox">${icon('Search',19)}<input id="query" type="search" autocomplete="off" spellcheck="false" placeholder="${hint}" aria-label="${title}"></div><div id="matches"></div>`,'search',false)
  const field=$<HTMLInputElement>('#query')
  const list=$('#matches')
  function results(){
    const raw=field.value.trim()
    const q=searchKey(raw).replace(/(.)역$/,'$1')
    if(!q){
      // 주요 역: 시청(0), 성수(10), 잠실(15), 강남(21), 사당(25), 신도림(33), 당산(36), 합정(37), 홍대입구(38)
      list.innerHTML=`<h3>${tr('주요 역','Major stations')}</h3>${[0,10,15,21,25,33,36,37,38].map(i=>stationRows(net,'L2',[i])).join('')}`
      return
    }
    const ranked:[number,string][]=[];
    for(const line of Object.values(net))line.stops.forEach((st,i)=>{
      if(isLoopLine(line.code)&&i===line.stops.length-1)return
      const keys=[st.name,st.en,st.code,displayCode(st.code),koreanInitials(st.name)].map(searchKey)
      if(st.code==='205')keys.push('ddp')
      const rank=keys.some(k=>k===q||k+'역'===q||k+'station'===q)?0:keys.some(k=>k.startsWith(q))?1:keys.some(k=>k.includes(q)||(k+'역').includes(q))?2:3
      if(rank<3)ranked.push([rank,stationRows(net,line.code,[i])])
    })
    const stations=ranked.sort((a,b)=>a[0]-b[0]).map(r=>r[1]).join('')
    list.innerHTML=(stations?`<h3>${tr('역','Stations')} (${ranked.length})</h3>`+stations:'')||`<p class="empty">${tr('일치하는 역이 없습니다.','No matching stations.')}</p>`
  }
  field.oninput=results
  field.onkeydown=e=>{
    if(e.key==='Enter'&&!e.isComposing){
      e.preventDefault()
      $('button',list)?.click()
    }
  }
  results();field.focus()
}
export function stationDialog(net:Network,plan:Journey){
  const line=plan.line
  modal(routeName(line)+tr(' 출발역 선택',' · Starting station'),stationRows(net,line.code,line.stops.map((_,i)=>i),plan.start),'stations')
  $('.here')?.scrollIntoView({block:'center',behavior:'instant'})
}
export function directions(plan:Journey){
  const {line,start}=plan
  const list=([1,-1] as Dir[]).map(dir=>{
    const target=terminal(line,dir)
    if(target===start)return ''
    const next=stationName(line.stops[start+dir])
    const distKm=(Math.abs(line.stops[start].d-line.stops[target].d)/1000).toFixed(1)
    const termName=stationName(line.stops[target])
    const dirTitle=isLoopLine(line.code)
      ?(dir===1?tr('내선순환 (시계 방향)','Inner Loop (Clockwise)'):tr('외선순환 (반시계 방향)','Outer Loop (Counter-clockwise)'))
      :tr(termName+'행','Bound for '+termName)
    return `<button class="list-row" data-dir="${dir}">${badge(line,line.stops[target].code,'num')}
     <span class="value"><strong>${dirTitle}</strong><small>${tr('다음 역 '+next+' · 종점까지 '+distKm+' km','Next · '+next+' · '+distKm+' km')}</small></span>
     ${plan.dir===dir?icon('Check',20):icon('ChevronRight',16)}</button>`
  }).join('')
  modal(tr('운행 방향 선택','Choose a direction'),`<h3>${tr(line.stops[start].name+'역 출발','From '+stationName(line.stops[start]))}</h3>${list}
  <button class="link-row" data-do="stations">${icon('MapPin',16)}${tr('출발역 변경','Change starting station')}</button>`,'directions')
}
export function serviceDialog(net:Network,feed?:Feed){
  const checked=tr('기준 시각 ','Time ')+jst(Date.now())+' KST'
  const rows=branches.map(code=>{
    const line=net[code],status=feed?.lines[code]
    const count=(feed?.estimates??[]).filter(t=>t.line===code).length
    return `<button class="list-row service" data-service="${code}">${badge(line)}<span class="value"><strong>${routeName(line)}</strong>
    <small>${escape(statusMessage(status))}</small></span>
    <span class="aside">${jstatus(status)}<small>${count?trainCount(count):tr('시뮬레이션 운행','Simulated')}</small></span>${icon('ChevronRight',14)}</button>`
  }).join('')
  modal(tr('운행 정보','Service status'),`<div class="caption">${icon('Radio',16)}<span>${checked}</span></div>
    ${operatorHeading('L2')}
    ${rows}
    <p class="note">${tr('서울 지하철 2호선 본선(43개 역 · 48.1 km), 성수지선(5개 역 · 5.4 km), 신정지선(5개 역 · 6.0 km) 총 51개 역을 시뮬레이션합니다.','Simulates Seoul Line 2 main loop (43 stations · 48.1 km), Seongsu branch (5.4 km), and Sinjeong branch (6.0 km) — 51 stations total.')}</p>
    <button class="link-row" data-do="credits">${icon('Info',17)}${tr('데이터 및 정보','Data & credits')}</button>`,'status')
}
function trainCount(n:number){
  return isEnglish()?n+(n===1?' train':' trains'):n+'편성'
}
export function trainRows(net:Network,ts:Vehicle[],selected?:Vehicle){
  return ts.map(t=>{
    const line=net[t.line]
    if(!line?.stops[t.from])return ''
    const end=t.from===t.destinationIndex
    const destStop=line.stops[t.destinationIndex]
    const dirLabel=isLoopLine(line.code)
      ?(t.dir===1?tr('내선순환','Inner Loop'):tr('외선순환','Outer Loop'))
      :tr((destStop?.name??t.destination)+'행','For '+(destStop?.en??t.destination))
    return `<button data-vehicle="${escape(t.id)}" class="list-row train-row ${selected?.id===t.id?'here':''}">${badge(line,t.line)}
      <span class="value"><strong>${dirLabel} <em>${escape(serviceType(t.type))}</em></strong><small>${rowText(t,line)} ${end?tr('· 회차','· Turning'):''}</small></span>
      <span class="aside"><small>${escape(t.number)}</small>${dataBadge(t)}</span>${icon('ChevronRight',15)}</button>`
  }).join('')
}
export function trainDialog(net:Network,plan:Journey,ts:Vehicle[],_filter?:string){
  const list=ts.filter(t=>t.line===plan.line.code)
  const text=!list.length?tr('출발역을 선택해 바로 승차하거나 직접 운전할 수 있습니다.','Choose a starting station to ride or drive.'):
    tr(routeName(plan.line)+'을(를) 운행 중인 열차를 선택할 수 있습니다.','Select a train currently running on '+routeName(plan.line)+'.')
  modal(tr('운행 열차 선택','Train list'),`
    <p class="note">${text}</p>
    ${trainRows(net,list.sort((a,b)=>a.from-b.from||b.dir-a.dir),plan.train)}`,'trains')
}
export function passengerDebugHtml(stats?:PassengerStats){
  if(!stats)return tr('운행 시작 후 실시간 승객 통계가 표시됩니다.','Live passenger metrics appear once a ride starts.')
  const statusMap={
    idle:tr('대기','Idle'),
    alighting:tr('하차 중','Alighting'),
    boarding:tr('탑승 중','Boarding'),
    done:tr('승하차 완료','Completed'),
  }
  return `${tr('전체','Total')}: <strong>${stats.totalCount}</strong> · ${tr('승강장','Platform')}: <strong>${stats.platformCount}</strong> · ${tr('열차 내부','Train')}: <strong>${stats.trainCount}</strong> · ${tr('승하차','Boarding')}: <strong>${statusMap[stats.boardingStatus]}</strong>`
}
export function settings(stats?:PassengerStats){
  const pills=(key:keyof Preferences,opts:[string,string][])=>`<div class="pills">${opts.map(([v,k])=>`<button data-pref="${key}" data-val="${v}" aria-pressed="${String(prefs[key])===v}">${k}</button>`).join('')}</div>`
  const toggle:[string,string][]=[['true',tr('켜기','On')],['false',tr('끄기','Off')]]
  const sfxLabel=tr('효과음 음량','Sound effects (SFX)')
  const bgmLabel=tr('배경음악 음량 (BGM)','Background music (BGM)')
  const bgmPct=prefs.bgm?Math.round(prefs.bgmVolume*100):0
  modal(tr('설정','Settings'),`
    <h3>${sfxLabel}</h3><div class="slider">${action('sound','Volume2',tr('전체 음소거','Mute all'),20,'sound')}<input type="range" aria-label="${sfxLabel}" data-range="volume" min="0" max="100" value="${Math.round(prefs.volume*100)}"><span id="vol-val">${Math.round(prefs.volume*100)}%</span></div>
    <h3>${bgmLabel}</h3><div class="slider">${icon('Music',18)}<input type="range" aria-label="${bgmLabel}" data-range="bgmVolume" min="0" max="100" value="${bgmPct}"><span id="bgm-vol-val">${bgmPct}%</span></div>
    ${pills('bgm',toggle)}
    <h3>${tr('그래픽 품질','Graphics')}</h3>${pills('quality',[['auto',tr('자동','Auto')],['high',tr('고화질','High')],['low',tr('저사양','Low')]])}
    <h3>${tr('시간대 조명 (O)','Outdoor lighting (O)')}</h3>${pills('light',TIME_PRESETS.map(p=>[p.id,tr(p.ko,p.en)]))}
    <h3>${tr('날씨 효과 (K)','Weather (K)')}</h3>${pills('weather',WEATHER_PRESETS.map(w=>[w.id,tr(w.ko,w.en)]))}
    <h3>${tr('승객 표시','Passengers')}</h3>${pills('passengers',toggle)}
    <h3>${tr('승객 시간대 혼잡도','Passenger crowding')}</h3>${pills('passengerCrowd',CROWD_PRESETS.map(p=>[p.id,tr(p.ko,p.en)]))}
    <h3>${tr('승객 밀도','Passenger density')}</h3>${pills('passengerDensity',[['low',tr('적음','Low')],['normal',tr('보통','Normal')],['high',tr('많음','High')]])}
    <h3>${tr('승객 애니메이션','Passenger animation')}</h3>${pills('passengerAnim',toggle)}
    <p class="note" id="passenger-debug">${passengerDebugHtml(stats)}</p>
    <h3>${tr('주행 흔들림','Camera shake')}</h3>${pills('shake',toggle)}
    <h3>${tr('수동 운전 제동 보조','Brake assist in Drive mode')}</h3>${pills('assist',toggle)}
    <p class="note">${tr('제동 보조를 켜면 곡선이나 역 진입 시 자동으로 감속을 도와줍니다. 출발, 가속, 출입문 조작은 수동입니다.','Brake assist slows the train before curves and stations. You still control departures, power and doors.')}</p>
    <button class="link-row" data-do="help">${icon('CircleHelp',17)}${tr('조작 방법','How to play')}</button>
    <button class="link-row" data-do="credits">${icon('Info',17)}${tr('정보 및 라이선스','About & licenses')}</button>`,'settings')
}
export function help(){
  modal(tr('조작 방법','How to play'),`<div class="guide">
    <h3>${tr('출발하기','Plan a trip')}</h3><p>${tr(
      '노선도에서 출발역을 선택하고 내선순환(시계 방향) 또는 외선순환(반시계 방향)을 정한 뒤 "승차하기" 또는 "운전하기"를 누르세요.',
      'Select a starting station on the map, choose Inner Loop or Outer Loop, and select Ride or Drive.')}</p>
    <h3>${tr('승차 모드 (자동 운행)','Ride (Auto)')}</h3><p>${tr(
      '자동 운행 시스템이 각 역에 정위치 정차하고 출입문을 개폐합니다. 마우스 드래그로 시점을 둘러보고, 하단 버튼이나 숫자키 1~5로 운전실·객실·창가·외부·전방 시점을 전환할 수 있습니다. 객실에서는 W·A·S·D 키로 이동할 수 있습니다.',
      'The train drives automatically and stops at every station. Drag to look around. Press 1–5 or V to switch between Cab, Interior, Window, Exterior and Front views. In Interior view, use W, A, S, D to walk.')}</p>
    <h3>${tr('수동 운전 모드','Drive (Manual)')}</h3><p>${tr(
      'Space 키로 출입문을 닫고 출발 준비가 되면 ↑/W 키로 가속(P1~P5)하세요. 타력 주행은 N 키, 제동은 ↓/S 키(B1~B8), 비상 제동은 B 키입니다. 역 정지선(STOP 표지) ±1.25m 이내에 정차한 뒤 Space 키로 출입문을 여세요.',
      'Close the doors with Space, then apply power with ↑/W. Coast with N, brake with ↓/S, and use B for emergency brake. Stop within 1.25 m of the STOP marker and press Space to open doors.')}</p>
    <div class="keys">${[
      ['출입문 개폐','Open or close doors','Space'],['가속 (노치 올림)','More power','↑ / W'],['제동 (노치 내림)','More braking','↓ / S'],
      ['타력 주행 (중립)','Coast (Neutral)','N'],['비상 제동','Emergency brake','B'],['카메라 시점 전환','Change view','V / 1–5'],
      ['시점 회전 / 줌','Look around or zoom',tr('드래그 / 휠','Drag / scroll')],['시점 초기화','Reset view','R'],
      ['자동/수동 운전 전환','Switch Ride / Drive','C'],['배속 전환','Simulation speed','T'],
      ['시간대 전환','Cycle time of day','O'],['날씨 전환','Cycle weather','K'],
      ['노선도 및 고저차','Route & elevation profile','L'],['전체 노선 맵 보기','Toggle route map','G'],
      ['일시정지 / 재개','Pause or resume','P'],['HUD 숨기기 / 보기','Toggle HUD','H'],['음소거','Mute or unmute','M'],
      ['전체 화면','Toggle fullscreen','F'],['메뉴','Menu','Esc']
    ].map(([ko,en,key])=>`<div><span>${tr(ko,en)}</span><kbd>${key}</kbd></div>`).join('')}</div>
    <p>${tr('운전이 익숙하지 않다면 설정에서 "제동 보조"를 켜고 연습해 보세요.','While learning to drive, you can enable Brake assist in Settings.')}</p>
    <button class="link-row" data-do="credits">${icon('Info',17)}${tr('데이터 정보','About the data')}</button></div>`,'help')
}
export function credits(){
  modal(tr('정보 · 크레딧 및 라이선스','About, credits & licenses'),`<div class="guide">
    <h3>${tr('서울 2호선 3D 시뮬레이터 (비공식 팬 프로젝트)','Seoul Line 2 3D Simulator (Unofficial Fan Project)')}</h3>
    <p>${tr(
      '본 사이트는 서울 지하철 2호선 본선(43개 역, 총 48.1 km)을 체험하는 비공식 개인 팬 프로젝트이며, 서울교통공사 및 관계 철도 운영기관과 어떠한 제휴·승인·연관도 없습니다.',
      'This is an unofficial personal fan project simulating Seoul Line 2 (43 stations, 48.1 km). It is not affiliated with, endorsed by, or connected to Seoul Metro or any transit operator.')}</p>
    <h3>${tr('안내방송 및 이벤트 음성','Announcements & ambient voices')}</h3>
    <p>${tr(
      '모든 역 안내방송, 객실 이벤트 음성, 의뢰인 NPC 대사 및 차임음은 TTS(음성 합성)와 자체 합성음으로 제작되었으며, 실제 지하철 방송 녹음이나 특정 성우와 무관합니다.',
      'All station announcements, cabin event voices, NPC dialogues, and arrival chimes are synthesized using TTS and procedural audio. They are not real transit recordings and are unrelated to any specific voice actor.')}</p>
    <h3>${tr('광고 및 개인정보 안내','Advertising & privacy')}</h3>
    <p>${tr(
      '운행 중에는 광고가 표시되지 않으며, 일시정지 화면에서만 Google AdSense 광고가 표시됩니다. 방문 통계 수집을 위해 Vercel Web Analytics를 사용하며, 설정과 스탬프/아이템 진행도는 브라우저 localStorage에만 저장됩니다.',
      'Ads are never shown while riding or driving; Google AdSense appears only on the pause screen. Vercel Web Analytics is used for page view statistics, and preferences/progress are stored locally in your browser.')}</p>
    <p><a href="/privacy.html" target="_blank" rel="noopener" style="color:#5adca9;text-decoration:underline">${tr('개인정보처리방침 보기','View Privacy Policy')}</a> · ${tr('문의','Contact')}: <code>[여기에 이메일 입력]</code></p>
    <h3>${tr('지도 데이터 및 3D 에셋 출처','Map data, 3D assets & open-source credits')}</h3>
    <p>${tr(
      '지도 배경(한강, 도로, 공원, 건물 윤곽, 지하철 출입구): © OpenStreetMap contributors (ODbL). 승객 캐릭터 모델: Kenney Mini Characters 1 (CC0 1.0 Universal, kenney.nl). 재질/환경맵 일부: Poly Haven (CC0).',
      'Map basemap (Han River, roads, parks, building footprints, subway exits): © OpenStreetMap contributors (ODbL). Passenger character models: Kenney Mini Characters 1 (CC0 1.0 Universal, kenney.nl). Materials/HDRI: Poly Haven (CC0).')}</p>
    <h3>${tr('원작 및 MIT 라이선스','Original project & MIT License')}</h3>
    <p>${tr(
      '본 프로젝트는 oneplus7profan-jpg/tokyo-subway-simulator (MIT License)를 기반으로 서울 2호선용으로 개작했습니다.',
      'Adapted for Seoul Line 2 from oneplus7profan-jpg/tokyo-subway-simulator (MIT License).')}</p>
    <pre style="white-space:pre-wrap;font-size:11px;line-height:1.45;padding:10px;border-radius:8px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);color:#b7c5d3">MIT License

Copyright (c) 2026 oneplus7profan-jpg and contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.</pre>
    </div>`,'credits')
}
