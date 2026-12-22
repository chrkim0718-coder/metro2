import {$,action,icon,identityNotice} from './ui.ts'
import {tr,isEnglish} from './i18n.ts'

// Keep both map canvases, the running game, and any open audio context mounted.
export const shell=`
  <section id="hub">
    <header id="topbar"></header>
    <div id="geography">
      <canvas id="base-map" aria-hidden="true"></canvas>
      <canvas id="markers"></canvas>
      <div id="shade"></div>
      <div id="hover-map" class="glass" hidden></div>
      <div id="selected-marker"><button data-do="stations"></button></div>
      <div id="panel-anchor">
        <button id="search" class="glass" data-do="search"></button>
        <article class="glass" id="card"></article>
        <button id="expand" data-do="expand" class="glass" hidden></button>
      </div>
      <div id="map-flags">
        <button id="positions" class="glass" data-do="trains"></button>
        <button class="glass" data-do="layers">${icon('Layers',18)}</button>
        <div id="layers" class="glass" hidden></div>
      </div>
      <div id="map-zoom"></div>
      <div id="scale"></div>
      <div id="map-footer"><span id="seoul-credit">SEOUL SUBWAY SIMULATOR – LINE 2</span> <button data-do="credits"></button></div>
      <div id="railbar" class="glass"></div>
      <div id="map-key"></div>
    </div>
  </section>
  <section id="game" hidden></section>
  <div id="loading" hidden><div class="loader"><img width="46" src="/mark.svg" alt=""><strong id="preparing"></strong><span id="loading-message"></span><div><i></i></div><button data-do="cancel-load"></button></div></div>
  <dialog id="modal" class="glass" aria-labelledby="dialog-title">
    <div class="dialog-head"><h2 id="dialog-title"></h2></div>
    <div id="dialog-content"></div>
  </dialog>
  <div id="toast" class="glass" role="status" hidden></div>`

export function renderChrome(onMap=false){
  $('#hub').setAttribute('aria-label',tr('서울 지하철 2호선 노선 맵','Seoul Subway Line 2 map'))
  $('#markers').setAttribute('aria-label',tr('서울 지하철 2호선 노선도. 역을 클릭해 선택할 수 있습니다.','Seoul Subway Line 2 map. Select a station.'))
  $('#topbar').innerHTML=`
    <div class="brand"><img src="/mark.svg" width="37" height="37" alt=""><div><b>SEOUL SUBWAY</b><span>LINE 2 SIMULATOR</span></div>
      <div class="identity-notice">${identityNotice()}</div>
    </div>
    <nav aria-label="${tr('메인','Main')}">
      <button id="continue" data-do="continue" aria-label="${tr('운행으로 돌아가기','Return to train')}" ${onMap?'':'hidden'}>${icon('Play',15)}<b>${tr('운행 복귀','Resume')}</b><strong>${tr('복귀','Back')}</strong></button>
      <button data-do="map-home" class="current">${icon('MapIcon',17)}<span>${tr('노선 맵','Route map')}</span></button>
      <button data-do="status" aria-label="${tr('운행 정보','Service status')}">${icon('Activity',19)}<span>${tr('운행 정보','Service status')}</span><i id="service-alert" hidden></i></button>
    </nav>
    <div class="tools">
      <button id="online" data-do="status"><i></i><span>${tr('정상 운행','Normal')}</span></button>
      <div class="tokyo-time"><time id="jst"></time><span>KST</span></div>
      <div class="languages" role="group" aria-label="${tr('표시 언어','Language')}">
        <button lang="ko" data-lang="ko" aria-label="한국어" aria-pressed="${!isEnglish()}">한국어</button>
        <button lang="en" data-lang="en" aria-label="English" aria-pressed="${isEnglish()}">EN</button>
      </div>
      <div class="toolset">
        ${action('sound','Volume2',tr('사운드 전환 (M)','Toggle sound (M)'),19,'sound')}
        ${action('settings','Settings',tr('설정','Settings'),19)}
        ${action('help','CircleHelp',tr('조작 방법','How to play'),20)}
        ${action('full','Fullscreen',tr('전체 화면 (F)','Full screen (F)'),19,'full')}
      </div>
    </div>`
  $('#search').innerHTML=`${icon('Search',18)}<span>${tr('역명 검색','Find a station')}</span><kbd>/</kbd>`
  $('#positions').innerHTML=`${icon('TrainFront',17)}<b>${tr('운행 열차','Trains')}</b><span id="live-count"></span>${icon('ChevronRight',15)}`
  const layers=$('[data-do=layers]')
  layers.title=tr('지도 표시','Map layers')
  layers.setAttribute('aria-label',layers.title)
  $('#map-zoom').innerHTML=`
    <div class="glass">${action('locate','LocateFixed',tr('선택 역으로 이동','Center on selection'),19)}${action('fit','Scan',tr('전체 노선 보기','Show whole line'),19)}</div>
    <div class="glass">${action('in','Plus',tr('확대','Zoom in'),21)}${action('out','Minus',tr('축소','Zoom out'),21)}</div>`
  $('#map-footer').innerHTML=`<span id="seoul-credit">SEOUL LINE 2 · © OpenStreetMap</span> <button data-do="credits">${tr('정보','Info')}</button>`
  $('#railbar').setAttribute('aria-label',tr('노선 선택','Choose a line'))
  $('#map-key').innerHTML=`<button type="button" id="my-train-btn" data-do="locate-player" hidden title="${tr('내 열차 위치로 이동','Center on your train')}"><i aria-hidden="true"></i><span>${tr('내 열차','My train')}</span></button><span><b class="tri"></b>${tr('운행 열차','Active trains')} <em id="number-model"></em></span><span id="exit-key" hidden><b class="exit-dot">1</b>${tr('출입구','Exits')}</span>`
  $('#loading-message').textContent=tr('열차 준비 중','Preparing train')
  $('[data-do=cancel-load]').textContent=tr('취소','Cancel')
  $('.dialog-head [data-do=dismiss]')?.remove()
  $('.dialog-head').insertAdjacentHTML('beforeend',action('dismiss','X',tr('닫기','Close'),21))
}
