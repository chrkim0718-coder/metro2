import {getLive} from '../server/live.mjs'
import shell from 'virtual:game-index'
import {pageMeta} from '../src/page-meta.ts'

// Link previews cannot depend on JavaScript, cookies or the player's preferences.
const englishShell=shell.replace('lang="ko"','lang="en"')
  .replaceAll(pageMeta.ko.title,pageMeta.en.title)
  .replace(pageMeta.ko.description,pageMeta.en.description)
  .replace(pageMeta.ko.social,pageMeta.en.social)
  .replace(pageMeta.ko.locale,pageMeta.en.locale)
  .replace('alt="불러오는 중"','alt="Loading"')

const headers={
  'X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'no-referrer',
  'X-Robots-Tag':'noindex, nofollow',
  'Permissions-Policy':'camera=(), microphone=(), geolocation=()'
}
const json=data=>Response.json(data,{headers:{...headers,'Cache-Control':'no-store'}})

export default {
  async fetch(request,env){
    const {pathname,searchParams}=new URL(request.url)
    if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405,headers:{Allow:'GET, HEAD'}})
    if(pathname==='/api/health')return json({app:'Tokyo Subway Simulator',status:'ok'})
    if(pathname==='/api/live'){
      try{
        return json(await getLive())
      }catch{
        return Response.json({error:'feed_unavailable'},{status:503,headers:{...headers,'Cache-Control':'no-store'}})
      }
    }
    if(pathname==='/'||pathname==='/index.html'){
      const html=searchParams.get('lang')?.toLowerCase()==='en'?englishShell:shell
      return new Response(request.method==='HEAD'?null:html,{headers:{...headers,
        'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-cache'}})
    }
    if(env?.ASSETS&&/^\/(assets|art|audio|data|items|materials|models|licenses)\/|^\/(mark\.svg|robots\.txt|ads\.txt|privacy\.html)$/.test(pathname))return env.ASSETS.fetch(request)
    return new Response('Not found',{status:404,headers})
  }
}
