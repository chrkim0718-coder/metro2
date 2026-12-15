import {TrainFront,TrainFrontTunnel, TramFront, Map as MapIcon, Activity, Volume2, VolumeOff, Fullscreen, Minimize,
 Settings2, Settings, CircleHelp, Compass, Layers, LocateFixed, Scan, Maximize, Plus, Minus, ChevronDown, ChevronUp, ArrowUpDown,
 ChevronRight, ChevronLeft, Search, X, List, Check, CheckCheck, ArrowRight, ArrowLeft, Radio, RadioTower, Circle,
 Gauge, Armchair, Users, Gamepad2, Pause, Play, FastForward, RotateCcw, RefreshCw, Info, Clock, WifiOff, DoorOpen, DoorClosed,
 Camera, Navigation, PersonStanding, MapPin, Keyboard, CircleAlert, Ellipsis, Eye, EyeOff, Zap, Move, ChevronsUp, ChevronsDown,
 ListFilter, Route, MousePointer2, PanelLeftClose, PanelLeftOpen, Sun, Moon, Sunset, CircleCheck, ExternalLink,
 Cloud, CloudRain, CloudLightning, Snowflake, Wind, Music} from 'lucide'
import {type Line,type Feed,type Vehicle} from './lines.ts'
import {displayCode,displayText,operatorSvg} from './identity.ts'
import {tr,operatorName,stationName,isEnglish} from './i18n.ts'

const icons={TrainFront,TrainFrontTunnel,TramFront,MapIcon,Activity,Volume2,VolumeOff,Fullscreen,Minimize,
 Settings2, Settings,CircleHelp,Compass,Layers,LocateFixed,Scan,Maximize,Plus,Minus,ChevronDown,ChevronUp,ArrowUpDown,
 ChevronRight,ChevronLeft,Search,X,List,Check,CheckCheck,ArrowRight,ArrowLeft,Radio,RadioTower,Circle,
 Gauge,Armchair,Users,Gamepad2,Pause,Play,FastForward,RotateCcw,RefreshCw,Info,Clock,WifiOff,DoorOpen,DoorClosed,
 Camera,Navigation,PersonStanding,MapPin,Keyboard,CircleAlert,Ellipsis,Eye,EyeOff,Zap,Move,ChevronsUp,ChevronsDown,
 ListFilter, Route, MousePointer2, PanelLeftClose, PanelLeftOpen, Sun, Moon, Sunset,CircleCheck,ExternalLink,
 Cloud, CloudRain, CloudLightning, Snowflake, Wind, Music}
export type Icon=keyof typeof icons
export const icon=(name:Icon,size=18,width=1.85)=>`<svg aria-hidden="true" class="ico" width="${size}" height="${size}" viewBox="0 0 24 24" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" fill="none">${icons[name].map(([tag,attrs])=>'<'+tag+' '+Object.entries(attrs).map(([k,v])=>k+'="'+v+'"').join(' ')+'/>').join('')}</svg>`
export const $=<T extends HTMLElement=HTMLElement>(selector:string,root:ParentNode=document):T=>root.querySelector<T>(selector)!
export const all=<T extends HTMLElement=HTMLElement>(selector:string,root:ParentNode=document)=>[...root.querySelectorAll<T>(selector)]
export const action=(name:string,ico:Icon,title:string,size=19,cls='')=>`<button type="button" data-do="${name}" title="${title}" aria-label="${title}" class="ib ${cls}">${icon(ico,size)}</button>`
export const escape=(s:unknown)=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
export function badge(line:Line, code=line.code, cls=''){
  const label = displayCode(code)
  const content = escape(label)
  return `<span class="badge ${cls}" style="--line:${line.color}" aria-label="${escape(label)}">${content}</span>`
}
export const operatorLabel=(code:string)=>`${operatorSvg(code)}${operatorName(code)}`
export const identityNotice=()=>`<small>${tr('비공식 팬 프로젝트 · 서울 2호선 시뮬레이터','Unofficial Fan Project · Seoul Line 2 Simulator')}</small>`
export const jstatus=(src?:Feed['lines'][string])=>{
  const kind=!src?'normal':src.stale?'unknown':src.status
  const label=src?.stale?tr('정보 지연','Stale'):kind==='normal'?tr('정상 운행','Normal'):kind==='disrupted'?tr('운행 지연','Alert'):src?.closed?tr('운행 종료','Ended'):tr('정상 운행','Normal')
  return `<span class="status ${kind}" aria-label="${label}"><i></i>${label}</span>`
}
export const basis=(t:Vehicle)=>t.basis==='live'?tr('실시간','Live'):t.basis==='timetable'?tr('시각표 기반','Timetable'):tr('순환 운행','Loop service')
export const rowText=(t:Vehicle,line:Line)=>stationName(line.stops[t.from])+(t.to===null?tr(' 정차 중',' · Stopped'):' → '+stationName(line.stops[t.to]))
export const dataBadge=(t:Vehicle)=>`<em class="src ${t.basis}">${basis(t)}</em>`
export const volumeIcon=(muted:boolean)=>icon(muted?'VolumeOff':'Volume2',19)
export function clockText(t:string){return t.slice(0,5)+'<small>'+t.slice(5)+'</small>'}
export type Preferences={muted:boolean;volume:number;bgm:boolean;bgmVolume:number;quality:'auto'|'high'|'low';light:'real'|'sunrise'|'day'|'golden'|'dusk'|'twilight'|'night';weather:'clear'|'cloudy'|'misty'|'overcast'|'wind'|'rain'|'storm'|'thunder'|'snow';assist:boolean;shake:boolean;passengers:boolean;passengerDensity:'low'|'normal'|'high';passengerCrowd:'rush'|'normal'|'late';passengerAnim:boolean}
export const defaults:Preferences={muted:false,volume:.74,bgm:true,bgmVolume:.65,quality:'auto',light:'real',weather:'clear',assist:false,shake:true,passengers:true,passengerDensity:'normal',passengerCrowd:'normal',passengerAnim:true}
export const prefs:Preferences={...defaults}
try{Object.assign(prefs,JSON.parse(localStorage.getItem('seoul2:prefs:v1')||'{}'))}catch{}
export function savePrefs(){try{localStorage.setItem('seoul2:prefs:v1',JSON.stringify(prefs))}catch{}}
let timer=0
export function toast(message:string,duration=3100){
  const el=$('#toast')
  el.textContent=displayText(message);el.hidden=false
  window.clearTimeout(timer);timer=window.setTimeout(()=>el.hidden=true,duration)
}
export function showError(e:unknown){
  console.error(e)
  toast(isEnglish()?'Unable to load the 3D scene. Check your connection and WebGL 2 support.':e instanceof Error?e.message:'3D 장면을 불러오는 중 오류가 발생했습니다.',6500)
}
