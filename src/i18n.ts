import type {Feed,Line,Stop} from './lines.ts'
import {pageMeta} from './page-meta.ts'
import {displayLine,displayText} from './identity.ts'

export type Language='ko'|'en'
const prefKey='seoul2:language:v1'
const supported=(s:unknown):s is Language=>s==='en'||s==='ko'

/** Share links override the saved preference for one visit. */
export function resolveLanguage(query:string, saved:string|null, preferred:readonly string[]):Language {
  const fromLink=new URLSearchParams(query).get('lang')?.toLowerCase()
  if(supported(fromLink))return fromLink
  if(supported(saved))return saved
  for(const tag of preferred){
    const base=tag.split(/[-_]/)[0].toLowerCase()
    if(supported(base))return base
  }
  return preferred.length?'ko':'ko'
}
function initialLanguage():Language{
  if(typeof window==='undefined')return 'ko'
  let saved=null
  try{saved=localStorage.getItem(prefKey)}catch{}
  return resolveLanguage(location.search,saved,navigator.languages?.length?navigator.languages:[navigator.language])
}
let language=initialLanguage()
export const isEnglish=()=>language==='en'
export const tr=(ko:string,en:string)=>isEnglish()?en:ko
export function applyDocumentLanguage(){
  document.documentElement.lang=language
  const meta=pageMeta[language]
  document.title=meta.title
  document.querySelector('meta[name="description"]')?.setAttribute('content',meta.description)
  document.querySelector('meta[property="og:title"]')?.setAttribute('content',meta.title)
  document.querySelector('meta[property="og:description"]')?.setAttribute('content',meta.social)
  document.querySelector('meta[property="og:locale"]')?.setAttribute('content',meta.locale)
  document.querySelector('#boot img')?.setAttribute('alt',tr('불러오는 중','Loading'))
}
export function setLanguage(next:Language){
  if(!supported(next))return
  language=next
  if(typeof window==='undefined')return
  applyDocumentLanguage()
  try{localStorage.setItem(prefKey,next)}catch{}
  try{
    const url=new URL(location.href)
    url.searchParams.set('lang',next)
    history.replaceState(history.state,'',url)
  }catch{}
}

export const lineName=(code:string)=>{
  const s=displayLine(code)
  return tr(s.name,s.en)
}
export const operatorName=(code:string)=>{
  const s=displayLine(code)
  return tr(s.operator,s.operatorEn)
}
export const modelName=(line:Line)=>tr(line.model,line.train.series+' Series VVVF')
export const stationName=(s:Pick<Stop,'name'|'en'>)=>tr(s.name,s.en||s.name)

const stationNames=new Map<string,string>()
export function registerStops(stops:readonly Stop[]){
  for(const s of stops)if(s.en)stationNames.set(s.name,s.en)
}
export const place=(ko:string)=>isEnglish()?stationNames.get(ko)??ko:ko

export function serviceType(label:string){
  const text=displayText(label)
  if(!isEnglish())return text
  if(text==='내선순환')return 'Inner Loop'
  if(text==='외선순환')return 'Outer Loop'
  return 'Local'
}

type Status=Feed['lines'][string]
export function statusMessage(s?:Status){
  if(!isEnglish())return s?.text||'정상 운행'
  if(!s)return 'Normal service'
  if(s.stale)return 'Last report out of date'
  if(s.closed)return 'Service has ended for the day'
  if(s.status==='normal')return 'Normal service'
  return 'Service information'
}
