import { inject } from '@vercel/analytics'
import '@fontsource-variable/inter'
import '@fontsource-variable/noto-sans-jp'
import '@fontsource/barlow-condensed/600.css'
import './style.css'
import './language.css'
import {isLoopLine,lines,loadNetwork,mainCode,home,jst,terminal,routeName,destIndex,progressAt,type Feed,type Journey,type Vehicle,type Dir,type Line} from './lines.ts'
import {RailMap,type Pick} from './map.ts'
import {icon,$,all,action,badge,jstatus,prefs,savePrefs,toast,showError,escape,basis,rowText,volumeIcon,clockText,operatorLabel,type Preferences} from './ui.ts'
import {displayCode,displayLine,displayText} from './identity.ts'
import {search,stationDialog,modal,lineList,trainDialog,settings,passengerDebugHtml,serviceDialog,directions,help,credits} from './dialogs.ts'
import {shell,renderChrome} from './shell.ts'
import {tr,isEnglish,applyDocumentLanguage,setLanguage,stationName,lineName,modelName,type Language} from './i18n.ts'
import {getStationMeta,levelLabel,platformLabel,TRANSFER_COLORS,transferLabel} from './station-meta.ts'
import type {Mode} from './simulation.ts'
import type {Game} from './game.ts'
import type {CareerMission} from './career.ts'
import {CareerLauncherUI} from './career-ui.ts'

const app=$('#app')
const delay=()=>new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()))
async function init(){
  inject()
  applyDocumentLanguage()
  const net=await loadNetwork()
  app.innerHTML=shell
  renderChrome()
  let journey=home(net.L2)
  let active:Game|undefined
  let feed:Feed|undefined
  let vehicles:Vehicle[]=[]
  let request=0,lastRequest=0
  const dlg=$<HTMLDialogElement>('#modal')
  const map=new RailMap($('#geography'),net,journey)
  new ResizeObserver(()=>{
    const list=$('.line-buttons')
    if(!list||list.scrollWidth<=list.clientWidth)return
    const current=$('[aria-pressed=true]',list)
    const x=current.offsetLeft-list.offsetLeft
    if(x<list.scrollLeft||x+current.offsetWidth>list.scrollLeft+list.clientWidth){
      list.scrollLeft=x-(list.clientWidth-current.offsetWidth)/2
    }
  }).observe($('#railbar'))
  const close=()=>{if(dlg.open)dlg.close();$('#layers').hidden=true}
  const status=()=>serviceDialog(net,feed)
  function tools(){
    const silent=prefs.muted||(prefs.volume===0&&prefs.voiceVolume===0&&(!prefs.bgm||prefs.bgmVolume===0))
    all('.sound').forEach(el=>{
      el.innerHTML=volumeIcon(silent)
      el.setAttribute('aria-pressed',String(!silent))
      el.title=silent?tr('소리 켜기 (M)','Unmute (M)'):tr('소리 끄기 (M)','Mute (M)')
      el.setAttribute('aria-label',el.title)
    })
    all('.full').forEach(el=>el.innerHTML=icon(document.fullscreenElement?'Minimize':'Fullscreen',19))
  }
  function changeLanguage(code:Language){
    setLanguage(code)
    close()
    $('#toast').hidden=true
    renderChrome(!!active?.onMap)
    renderCard()
    layers()
    map.refreshLanguage()
    active?.refreshLanguage()
    clock();sync();tools()
    const control=$('[data-lang="'+code+'"]')
    control.focus({preventScroll:true})
    document.fonts.ready.then(()=>map.invalidate())
  }
  function clock(){
    const now=jst(Date.now())
    $('#jst').innerHTML=clockText(now)
  }
  function sync(){
    const online=$('#online')
    online.className='live'
    $('span',online).textContent=tr('정상 운행','Active')
    online.setAttribute('aria-label',tr('운행 상태','Service status')+' · '+$('span',online).textContent)
    online.title=tr('서울 지하철 2호선 순환선 시뮬레이션 운행 중','Seoul Subway Line 2 loop simulation active')
    $('#live-count').textContent=vehicles.length?String(vehicles.length):''
    if($('#number-model'))$('#number-model').textContent=vehicles.length+tr('편성','')
    $('#service-alert').hidden=true
    if($('#line-status'))$('#line-status').innerHTML=jstatus(feed?.lines[journey.line.code])
  }
  async function poll(){
    // 서울 2호선 본선(내선/외선 각 6편성) + 성수지선(2편성) + 신정지선(2편성) 시간표 주기 기반 열차 배치
    const now=Date.now()
    const phaseMin=((now/60000)%60)/60
    const line=net.L2
    const n=line.stops.length-1
    const loopTrains:Vehicle[]=[]
    for(let i=0;i<6;i++){
      const posF=((i/6)+phaseMin*0.65)%1
      const fIdx=Math.min(n-1,Math.floor(posF*n))
      loopTrains.push({
        id:'L2-IN-'+(201+i),number:String(2010+i*2),line:'L2',
        from:fIdx,to:fIdx+1,dir:1,destination:'시청',type:'내선순환',
        delay:0,updatedAt:now,progress:(posF*n)%1,segmentSeconds:92,
        destinationIndex:n,basis:'timetable',stopIndices:[]
      })
      const posR=((i/6)+phaseMin*0.65+0.08)%1
      const rIdx=Math.max(1,n-Math.floor(posR*n))
      loopTrains.push({
        id:'L2-OUT-'+(201+i),number:String(2011+i*2),line:'L2',
        from:rIdx,to:rIdx-1,dir:-1,destination:'시청',type:'외선순환',
        delay:0,updatedAt:now,progress:(posR*n)%1,segmentSeconds:92,
        destinationIndex:0,basis:'timetable',stopIndices:[]
      })
    }
    for(const bCode of ['L2S','L2J'] as const){
      const bl=net[bCode]
      if(!bl)continue
      const bn=bl.stops.length-1
      const pf=(phaseMin*3.5)%1
      const fIdx=Math.min(bn-1,Math.floor(pf*bn))
      const pr=(phaseMin*3.5+0.5)%1
      const rIdx=Math.max(1,bn-Math.floor(pr*bn))
      const prefix=bCode==='L2S'?5010:6010
      loopTrains.push({
        id:bCode+'-F1',number:String(prefix),line:bCode,
        from:fIdx,to:fIdx+1,dir:1,destination:bl.stops[bn].name,type:'지선',
        delay:0,updatedAt:now,progress:(pf*bn)%1,segmentSeconds:110,
        destinationIndex:bn,basis:'timetable',stopIndices:[]
      },{
        id:bCode+'-R1',number:String(prefix+1),line:bCode,
        from:rIdx,to:rIdx-1,dir:-1,destination:bl.stops[0].name,type:'지선',
        delay:0,updatedAt:now,progress:(pr*bn)%1,segmentSeconds:110,
        destinationIndex:0,basis:'timetable',stopIndices:[]
      })
    }
    feed={
      now,
      lines:{
        L2:{status:'normal',text:'정상 운행',updatedAt:now,source:null,stale:false,trainsAvailable:true},
        L2S:{status:'normal',text:'정상 운행',updatedAt:now,source:null,stale:false,trainsAvailable:true},
        L2J:{status:'normal',text:'정상 운행',updatedAt:now,source:null,stale:false,trainsAvailable:true}
      },
      trains:[],estimates:loopTrains,feeds:{}
    }
    vehicles=loopTrains
    map.setFeed(vehicles,now)
    sync()
  }

  function renderCard(){
    const scroller=$('.line-buttons')
    const old=Number(scroller?.scrollLeft||0)
    const previous=scroller?.querySelector<HTMLElement>('[aria-pressed=true]')?.dataset.line
    const {line,start,train,dir}=journey
    const code=mainCode(line.code),end=destIndex(journey)
    const label=displayLine(line.code)
    const origin=line.stops[start],destination=line.stops[end]
    const model=modelName(line)
    const track=train?rowText(train,line):stationName(origin)
    const dirLabel=isLoopLine(line.code)
      ?(dir===1?tr('내선순환 (시계 방향)','Inner Loop'):tr('외선순환 (반시계 방향)','Outer Loop'))
      :tr(stationName(destination)+'행','For '+stationName(destination))
    document.documentElement.style.setProperty('--route',line.color)
    const title=lineName(line.code)
    const vehicleText=train?`<button data-do="trains" class="journey-source">${icon('Radio',15)}<b>${escape(train.number)}</b> <span>${basis(train)}</span>${icon('ChevronRight',14)}</button>`:''
    const originMeta=getStationMeta(origin.code)
    const metaStrip=originMeta?`<div class="station-meta-strip">
      <span class="meta-fact">${escape(levelLabel(originMeta.level,isEnglish()))} · ${escape(platformLabel(originMeta.platform,isEnglish()))}</span>
      ${originMeta.transfers.length?`<span class="meta-transfers">${originMeta.transfers.map(t=>`<span class="transfer-chip" style="--tc:${TRANSFER_COLORS[t]||'#00A84D'}">${escape(transferLabel(t,isEnglish()))}</span>`).join('')}</span>`:''}
      <button type="button" class="inspect-btn" data-do="inspect" title="${tr('역 주변 건물·출입구 확대','Zoom into station surroundings & exits')}">${icon('MapPin',13)}${tr('역 주변','Area')}</button>
    </div>`:''
    $('#card').innerHTML=`<div class="card-heading">
        <button data-do="lines" id="choose-line">${badge(line,line.code)}
          <span class="line-name"><span class="operator-name">${operatorLabel(line.code)}</span><strong>${title}</strong><small lang="${tr('en','ko')}">${tr(label.en,label.name)}</small></span>${icon('ChevronDown',16)}</button>
        <button data-do="status" id="line-status">${jstatus(feed?.lines[line.code])}</button>
        ${action('collapse','X',tr('패널 닫기','Collapse panel'),17,'hide-card')}
      </div>
      <div class="art" style="background:linear-gradient(135deg,#0d261a 0%,#006633 60%,#00a84d 100%)">
        <img class="train-photo" src="/art/photo/L2.webp" alt="${escape(model)}" decoding="async">
        <div class="art-label"><strong>${model}</strong><span>${line.train.count}${tr('량 편성',' cars')}</span></div>
        <button class="switch-model" data-do="trains" title="${tr('운행 중인 열차 선택','Pick a train on this line')}">${icon('TrainFront',15)}${tr('열차 선택','Pick train')}${icon('ChevronRight',13)}</button>
      </div>
      <div class="choices">
        ${vehicleText}
        <div class="journey">
          <div class="dots"><i></i><i></i></div>
          <button data-do="stations" class="choose" aria-label="${tr('출발역','From')} ${stationName(origin)}" title="${escape(track)}">
            <span>${train?tr('현재 위치','At'):tr('출발역','From')}</span>
            <strong class="${track.length>(isEnglish()?13:7)?'long':''}">${escape(track)}</strong>
            ${train?'':'<small>'+displayCode(origin.code)+'</small>'}${icon('ChevronDown',15)}
          </button>
          <button data-do="directions" class="choose" aria-label="${tr('운행 방향','Direction')} ${escape(dirLabel)}" title="${escape(dirLabel)}">
            <span>${tr('운행 방향','Direction')}</span><strong class="${dirLabel.length>(isEnglish()?13:8)?'long':''}">${escape(dirLabel)}</strong>
            <small>${displayCode(destination.code)}</small>${icon('ChevronDown',15)}
          </button>
          ${action('reverse','ArrowUpDown',tr('반대 방향 전환','Reverse direction'),17)}
        </div>
        ${metaStrip}
        <div class="actions">
          <button class="btn light" data-do="career">${icon('Zap',18)}${tr('커리어','Career')}</button>
          <button class="btn light" data-do="ride">${icon('Armchair',19)}${tr('승차하기','Ride')}</button>
          <button class="btn amber" data-do="drive">${icon('Gauge',20,2.1)}${tr('운전하기','Drive')}</button>
        </div>
      </div>`
    $('#selected-marker button').innerHTML=`<span class="mark-label">${train?icon('TrainFront',16):'<span>'+displayCode(origin.code)+'</span>'}<b>${train?escape(train.number):stationName(origin)}</b></span>`
    $('#selected-marker button').dataset.do=train?'trains':'stations'
    $('#railbar').innerHTML=`<button class="line-menu" data-do="lines">${icon('List',17)}<span>${tr('노선','Lines')}</span></button><div class="line-buttons">${lines.map(k=>
      `<button data-line="${k}" title="${routeName(net[k])}" aria-label="${routeName(net[k])}" aria-pressed="${code===k}" style="--line:${net[k].color}">${badge(net[k],k)}</button>`).join('')}</div>`
    $('#expand').innerHTML=badge(line)+title+icon('ChevronRight',16)
    const list=$('.line-buttons')
    if(list.scrollWidth>list.clientWidth){
      if(code===previous)list.scrollLeft=old
      else{
        const current=$('[aria-pressed=true]',list)
        list.scrollLeft=current.offsetLeft-list.offsetLeft-list.clientWidth/2+current.offsetWidth/2
      }
    }
  }
  function select(plan:Journey,fly:'none'|'center'|'fit'|'reveal'='none',reopen=true){
    if(reopen)close()
    journey=plan
    if(reopen){
      $('#card').hidden=false;$('#expand').hidden=true
      $('#geography').classList.remove('reduced')
    }
    renderCard();map.setJourney(plan,fly)
  }
  function chooseStation(line:Line,start:number,fly:'none'|'center'|'reveal'='reveal'){
    const dir=start===line.stops.length-1?-1:start===0?1:journey.line===line?journey.dir:1
    select({line,start,dir},fly)
  }
  function chooseTrain(t:Vehicle){
    const line=net[t.line]
    if((t.destinationIndex-t.from)*t.dir<=0){
      chooseStation(line,t.from,'center')
      toast(tr('이 열차는 종착역에 도착했습니다. 이 역에서 새로 출발할 수 있습니다.','This train has reached its last stop. Start a new trip from here.'));return
    }
    select({line,start:t.from,dir:t.dir,train:t},'center')
  }
  function clickStation(p:Pick){
    chooseStation(p.line,p.index)
  }
  map.onPick=p=>p.train?chooseTrain(p.train):clickStation(p)
  map.onStation=clickStation
  map.onBlank=()=>{$('#layers').hidden=true}
  function layers(){
    const layer=$('#layers')
    layer.innerHTML=`<h3>${tr('지도 레이어','Map layers')}</h3>${([['city',tr('서울 지도·도로·한강','Seoul map & roads')],['details',tr('건물·출입구 상세','Buildings & exits')],['labels',tr('역명·지명 표시','Station & place names')]] as const).map(([k,name])=>{
     const state=k==='city'?map.cityVisible:k==='details'?map.detailsVisible:map.labels
     return `<button class="check" data-toggle="${k}" role="switch" aria-checked="${state}"><span>${name}</span><i></i></button>`
    }).join('')}
     <h3>${tr('열차 표시','Trains')}</h3><div class="pills">${[['all',tr('표시','Show')],['off',tr('숨김','Off')]].map(([k,l])=>`<button data-show="${k}" aria-pressed="${map.trains===k}">${l}</button>`).join('')}</div>
     <button data-do="line-fit" class="link-row">${icon('Route',16)}${tr('전체 노선 보기','Show whole line')}</button>`
    $('#map-key').hidden=map.trains==='off'
  }
  function sound(){
    prefs.muted=!prefs.muted
    if(!prefs.muted&&!prefs.volume&&!prefs.voiceVolume&&(!prefs.bgm||!prefs.bgmVolume)){prefs.volume=.65;prefs.voiceVolume=.95}
    savePrefs();tools();active?.applySettings()
    if(!active)toast(prefs.muted?tr('사운드를 껐습니다','Sound off'):tr('열차 사운드를 켰습니다','Train sounds on'),1700)
  }
  function full(){
    (document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()).catch(()=>toast(tr('이 브라우저에서는 전체 화면을 지원하지 않습니다.','Full screen is unavailable in this browser.')))
  }
  function preference(k:keyof Preferences,v:string){
    Object.assign(prefs,{[k]:v==='true'?true:v==='false'?false:v})
    if(k==='bgm'){
      if(prefs.bgm&&prefs.bgmVolume===0)prefs.bgmVolume=.35
      const pct=prefs.bgm?Math.round(prefs.bgmVolume*100):0
      const slider=document.querySelector<HTMLInputElement>('[data-range=bgmVolume]')
      if(slider)slider.value=String(pct)
      const val=document.querySelector('#bgm-vol-val')
      if(val)val.textContent=pct+'%'
    }
    all('[data-pref="'+k+'"]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.val===v)))
    savePrefs();tools();active?.applySettings()
    const dbg=document.querySelector('#passenger-debug')
    if(dbg)dbg.innerHTML=passengerDebugHtml(active?.passengerStats())
  }
  function back(){
    request++;$('#loading').hidden=true
    active?.dispose();active=undefined
    $('#game').hidden=true;$('#hub').hidden=false
    map.player=undefined;$('#continue').hidden=true
    map.setVisible(true);close();tools()
  }
  function chart(line:Line,d:number,dir:Dir){
    $('#game').hidden=true;$('#hub').hidden=false;$('#continue').hidden=false
    map.setVisible(true);map.showPlayer(line,d,dir)
    tools()
  }
  function continueGame(){
    if(!active?.onMap||!map.player)return
    close()
    $('#continue').hidden=true;map.player=undefined
    map.setVisible(false);$('#game').hidden=false;$('#hub').hidden=true
    active.fromMap()
  }
  async function play(mode:Mode,plan=journey,mission?:CareerMission){
    close()
    careerLauncher.hide()
    if(plan===journey&&plan.train&&feed){
      plan={...plan,train:{...plan.train,progress:progressAt(plan.train,(Date.now()-feed.now)/1000)}}
    }
    const token=++request
    $('#continue').hidden=true;map.player=undefined
    $('#loading').hidden=false
    $('#preparing').textContent=mission?`🎯 ${mission.title}`:lineName(plan.line.code)+tr(' · ',' · ')+modelName(plan.line)
    $('#loading-message').textContent=tr('열차 준비 중','Preparing train')
    const audio=active?.audioContext??(!window.AudioContext?undefined:new AudioContext({latencyHint:'interactive'}))
    void audio?.resume().catch(()=>{})
    active?.dispose(true);active=undefined
    try{
      await delay()
      let Game: typeof import('./game.ts').Game
      try {
        ;({Game} = await import('./game.ts'))
        try { sessionStorage.removeItem('seoul2:chunk-reload') } catch {}
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        if (/dynamically imported module|module script failed|ChunkLoadError/i.test(msg)) {
          const key = 'seoul2:chunk-reload'
          if (!sessionStorage.getItem(key)) {
            sessionStorage.setItem(key, '1')
            location.reload()
            return
          }
        }
        throw err
      }
      if(token!==request){void audio?.close();return}
      const game=new Game(net,plan,mode,audio,{
        back,chart,restart:(m,p,ms)=>void play(m,p,ms),
        openCareer:()=>careerLauncher.show('career'),
        startMission:ms=>startCareerMission(ms),
        settings:()=>{settings(active?.passengerStats());tools()},help,
        message:text=>$('#loading-message').textContent=displayText(text),
        full,sound,vehicles:()=>({vehicles,now:feed?.now??0})
      },mission)
      active=game
      map.setVisible(false)
      $('#hub').hidden=true;$('#game').hidden=false
      await game.open()
      if(token!==request)return
      $('#loading').hidden=true;tools()
      game.begin()
    }catch(e){
      if(token!==request)return
      if(!active)void audio?.close()
      back();showError(e)
    }
  }
  function execute(k:string){
    const {line,start,dir}=journey
    switch(k){
      case 'dismiss':close();break
      case 'continue':continueGame();break
      case 'map-home':map.home();break
      case 'collapse':$('#card').hidden=true;$('#expand').hidden=false;$('#geography').classList.add('reduced');break
      case 'expand':$('#card').hidden=false;$('#expand').hidden=true;$('#geography').classList.remove('reduced');break
      case 'search':search(net,journey);break
      case 'lines':modal(tr('노선 선택','Choose a line'),lineList(net,branchesSorted(),line.code),'lines');break
      case 'stations':stationDialog(net,journey);break
      case 'directions':directions(journey);break
      case 'reverse':{
        const flip=dir===1?-1:1
        const atEnd=terminal(line,flip)===start
        select({line,start:atEnd?destIndex(journey):start,dir:flip},'reveal');break
      }
      case 'trains':trainDialog(net,journey,vehicles);break
      case 'status':status();break
      case 'refresh':void poll();break
      case 'layers':layers();$('#layers').hidden=!$('#layers').hidden;break
      case 'locate':map.locate();break
      case 'locate-player':map.locatePlayer();break
      case 'inspect':map.inspectSelected();break
      case 'fit':map.fit();break
      case 'line-fit':map.fit(line);close();break
      case 'in':map.zoom(1.5);break
      case 'out':map.zoom(1/1.5);break
      case 'settings':settings(active?.passengerStats());tools();break
      case 'help':help();break
      case 'credits':credits();break
      case 'sound':sound();break
      case 'full':full();break
      case 'career':careerLauncher.show('career');break
      case 'ride':case 'drive':void play(k);break
      case 'cancel-load':back();break
    }
  }
  function branchesSorted(){return [...lines]}
  app.addEventListener('click',ev=>{
    const el=ev.target as HTMLElement
    if(el===dlg){const b=dlg.getBoundingClientRect();if(ev.clientX<b.left||ev.clientX>b.right||ev.clientY<b.top||ev.clientY>b.bottom)close();return}
    if(!el.closest('#map-flags'))$('#layers').hidden=true
    const button=el.closest<HTMLButtonElement>('button')
    if(!button||button.disabled)return
    const a=button.dataset
    if(a.lang==='en'||a.lang==='ko')changeLanguage(a.lang)
    else if(a.do)execute(a.do)
    else if(a.line)select(home(net[a.line]),'fit')
    else if(a.branch)stationDialog(net,home(net[a.branch]))
    else if(a.stop){
      const [code,index]=a.stop.split(',')
      chooseStation(net[code],Number(index),'center')
    }else if(a.service){const plan=home(net[a.service]);select(plan,'fit');trainDialog(net,plan,vehicles)}
    else if(a.vehicle){
      const t=vehicles.find(v=>v.id===a.vehicle)
      if(t)chooseTrain(t)
      else{trainDialog(net,journey,vehicles);toast(tr('열차 목록을 업데이트했습니다.','Train list updated'))}
    }else if(a.dir){
      select({...journey,dir:Number(a.dir) as Dir,train:undefined},'reveal')
    }else if(a.pref&&a.val)preference(a.pref as keyof Preferences,a.val)
    else if(a.toggle||a.show){
      if(a.toggle==='solo')map.solo=!map.solo
      if(a.toggle==='labels')map.labels=!map.labels
      if(a.toggle==='city')map.cityVisible=!map.cityVisible
      if(a.toggle==='details')map.detailsVisible=!map.detailsVisible
      if(a.show)map.trains=a.show as typeof map.trains
      layers();map.invalidate()
    }
  })
  app.addEventListener('input',ev=>{
    const el=ev.target as HTMLInputElement
    if(el.dataset.range==='volume'){
      prefs.volume=Number(el.value)*.01
      if(prefs.volume>0)prefs.muted=false
      $('#vol-val').textContent=el.value+'%';tools();savePrefs();active?.applySettings()
    }else if(el.dataset.range==='voiceVolume'){
      prefs.voiceVolume=Number(el.value)*.01
      if(prefs.voiceVolume>0)prefs.muted=false
      $('#voice-vol-val').textContent=el.value+'%';tools();savePrefs();active?.applySettings()
    }else if(el.dataset.range==='bgmVolume'){
      prefs.bgmVolume=Number(el.value)*.01
      prefs.bgm=prefs.bgmVolume>0
      if(prefs.bgmVolume>0)prefs.muted=false
      $('#bgm-vol-val').textContent=el.value+'%'
      all('[data-pref=bgm]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.val===String(prefs.bgm))))
      tools();savePrefs();active?.applySettings()
    }
  })
  window.addEventListener('keydown',ev=>{
    if(ev.metaKey||ev.ctrlKey||ev.altKey||dlg.open||(ev.target as HTMLElement).matches('input,select'))return
    if(!$('#loading').hidden){if(ev.key==='Escape')back();return}
    if(ev.code==='KeyM')sound()
    else if(ev.code==='KeyF')full()
    else if(active?.onMap&&(ev.key==='Escape'||ev.code==='KeyG'))continueGame()
    else if(active&&!active.onMap)active.key(ev)
    else if(ev.key==='/'){ev.preventDefault();search(net,journey)}
    else if(ev.key==='Escape')close()
    else if(ev.key==='+')map.zoom(1.55)
    else if(ev.key==='-')map.zoom(1/1.55)
    else if(ev.key==='ArrowRight'||ev.key==='ArrowLeft'){
      ev.preventDefault()
      const stops=journey.line.stops
      const n=stops.length-1
      const delta=ev.key==='ArrowRight'?1:-1
      const next=(journey.start+delta+n)%n
      chooseStation(journey.line,next,'center')
    }
  })
  document.addEventListener('fullscreenchange',tools)
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)active?.autoPause()
    else if(Date.now()-lastRequest>15000)void poll()
  })
  function startCareerMission(mission:CareerMission){
    const line=net[mission.lineCode]??net.L2
    const idx=Math.max(0,line.stops.findIndex(s=>s.name===mission.startStationName))
    prefs.weather=mission.weather
    prefs.light=mission.light
    savePrefs()
    const plan:Journey={line,start:idx,dir:mission.dir}
    select(plan,'none',false)
    void play('drive',plan,mission)
  }
  const careerLauncher=new CareerLauncherUI(
    mission=>startCareerMission(mission),
    ()=>{}
  )
  clock();setInterval(clock,500)
  renderCard();tools();void poll()
  careerLauncher.show('mode')
}
init().catch(e=>{console.error(e);app.textContent=tr('시뮬레이터를 불러오지 못했습니다. 연결과 지도 데이터를 확인해 주세요.','Unable to load the map. Check your connection and reload the page.')})
