/**
 * Seoul OpenStreetMap vector atlas loader & renderer.
 * Renders real Han River & tributary polygons, parks, 5-tier road/rail hierarchy,
 * tiled local streets, street-zoom building footprints, station exit badges,
 * bridge decks, Seongsu/Sinjeong branch lines, and zoom-aware place labels.
 */

export async function unzip(file:string){
  const res=await fetch(file)
  if(!res.ok||!res.body)throw new Error('지도를 불러올 수 없습니다')
  return new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
}

export type Viewport={x:number;y:number;z:number;w:number;h:number;cx:number;cy:number;ratio:number}
export type Box=[x:number,y:number,w:number,h:number]

export type BranchStop={code:string;name:string;en:string;x:number;y:number;transfer:string[]}
export type BranchInfo={id:string;name:string;en:string;path:number[];stops:BranchStop[];path2d:Path2D}

type StreetTile={x:number;y:number;raw:number[][];path?:Path2D}
type BuildingTile={x:number;y:number;pts:number[];path?:Path2D}
type ShoreRaw={decks:number[][];cycle:number[][];link:number[][];platforms:[number,number[]][]}
type ShorePaths={decks:Path2D;cycle:Path2D;links:Path2D;platforms:Path2D}
export type PlaceEntry=[kind:string,x:number,y:number,label:string,heading?:number]
export type ExitGate=[stationId:number,x:number,y:number,ref:string]

export interface SeoulAtlas {
  bounds:[number,number,number,number]
  waterPath:Path2D
  parkPath:Path2D
  roadPaths:Path2D[]
  streetTiles:StreetTile[]
  places:PlaceEntry[]
  miniPlaces:PlaceEntry[]
  branches:BranchInfo[]
  detailSize:number
  buildingTiles:BuildingTile[]
  gates:ExitGate[]
  shoreRaw:ShoreRaw|null
  shorePaths?:ShorePaths
}

function pathOf(raw:number[][],closed=false){
  const path=new Path2D()
  for(const xy of raw){
    if(xy.length<4)continue
    path.moveTo(xy[0],xy[1])
    for(let i=2;i<xy.length;i+=2)path.lineTo(xy[i],xy[i+1])
    if(closed)path.closePath()
  }
  return path
}

function traceBlocks(path:Path2D,ox:number,oy:number,points:number[]){
  for(let i=0;i<points.length;){
    const n=points[i++]
    let x=ox+points[i++],y=oy+points[i++]
    path.moveTo(x,y)
    for(let j=1;j<n;j++){
      x+=points[i++];y+=points[i++]
      path.lineTo(x,y)
    }
    path.closePath()
  }
}

const PLACE_SETTINGS:Record<string,[minZoom:number,color:string,scale:number]>={
  place:[.095,'#dcceb3',.96],
  civic:[.24,'#c5bfa9',.9],
  span:[.045,'#9ad5e0',1.02],
  han:[0,'#6ab2d6',1.08],
  river:[.055,'#64a8c4',.88],
  park:[.045,'#72aa9b',.9],
  peak:[.03,'#739c92',.94],
  dong:[.048,'#7c98aa',.95],
  bridge:[.135,'#92aab7',.88],
  road:[.135,'#99aeb9',.84],
  avenue:[.31,'#9bb1bd',.88],
  lane:[.50,'#829ca9',.81]
}
const PLACE_ORDER=Object.keys(PLACE_SETTINGS)
const MAJOR_LANDMARKS=new Set(['남산','서울숲','여의도공원','선유도공원','올림픽공원','관악산','용산공원','서울월드컵경기장','북악산'])
const ROAD_COLORS=['#334550','#415560','#4e636e','#5b717c','#46565c']

const collision=(a:Box,b:Box,space=0)=>a[0]<b[0]+b[2]+space&&a[0]+a[2]+space>b[0]&&a[1]<b[1]+b[3]+space&&a[1]+a[3]+space>b[1]

let atlasPromise:Promise<SeoulAtlas|null>|null=null
let atlasCache:SeoulAtlas|null=null

export function getLoadedAtlas():SeoulAtlas|null{
  return atlasCache
}

export function loadSeoulAtlas():Promise<SeoulAtlas|null>{
  if(atlasCache)return Promise.resolve(atlasCache)
  if(!atlasPromise){
    atlasPromise=(async()=>{
      try{
        const buf=await unzip('/data/seoul-streets.bin')
        const raw=JSON.parse(new TextDecoder().decode(buf))
        const places:PlaceEntry[]=raw.places??[]
        places.sort((a,b)=>{
          const ia=PLACE_ORDER.indexOf(a[0]),ib=PLACE_ORDER.indexOf(b[0])
          return (ia<0?99:ia)-(ib<0?99:ib)
        })
        const atlas:SeoulAtlas={
          bounds:raw.bounds,
          waterPath:pathOf(raw.water.flat(),true),
          parkPath:pathOf(raw.park.flat(),true),
          roadPaths:(raw.layers as number[][][]).map(layer=>pathOf(layer)),
          streetTiles:(raw.tiles as [number,number,number[][]][]).map(([x,y,r])=>({x,y,raw:r})),
          places,
          miniPlaces:places.filter(([kind])=>kind==='han'||kind==='span'||kind==='river'||kind==='park'),
          branches:(raw.branches??[]).map((b:Omit<BranchInfo,'path2d'>)=>({
            ...b,
            path2d:pathOf([b.path])
          })),
          detailSize:raw.detail?.size??720,
          buildingTiles:(raw.detail?.tiles??[]).map(([x,y,pts]:[number,number,number[]])=>({x,y,pts})),
          gates:raw.detail?.gates??[],
          shoreRaw:raw.detail?.shore??null
        }
        atlasCache=atlas
        return atlas
      }catch(err){
        console.warn('Failed to load Seoul OSM vector atlas:',err)
        return null
      }
    })()
  }
  return atlasPromise
}

export function drawAtlasBase(
  ctx:CanvasRenderingContext2D,
  atlas:SeoulAtlas,
  cx:number,cy:number,
  vx:number,vy:number,
  z:number,w:number,h:number,
  opts:{details:boolean;compact?:boolean}
){
  ctx.fillStyle='#0f222d'
  ctx.fillRect(0,0,w,h)

  ctx.save()
  ctx.translate(cx,cy)
  ctx.scale(z,z)
  ctx.translate(-vx,-vy)
  ctx.lineJoin='round'
  ctx.lineCap='round'

  // Parks & green areas
  ctx.fillStyle='#163833'
  ctx.fill(atlas.parkPath,'evenodd')

  // Han River & tributaries
  ctx.fillStyle='#124964'
  ctx.fill(atlas.waterPath,'evenodd')

  // Building footprints & riverfront decks/platforms at street zoom
  if(opts.details&&!opts.compact){
    if(z>=.128){
      const dx=w*.5/z+380,dy=h*.5/z+380
      const size=atlas.detailSize
      ctx.save()
      ctx.fillStyle='#213946'
      ctx.strokeStyle='#314d5c'
      ctx.lineWidth=.7/z
      ctx.globalAlpha=Math.min(1,(z-.128)*5.2)
      for(const tile of atlas.buildingTiles){
        if(tile.x>vx+dx||tile.y>vy+dy||tile.x+size<vx-dx||tile.y+size<vy-dy)continue
        if(!tile.path){
          tile.path=new Path2D()
          traceBlocks(tile.path,tile.x,tile.y,tile.pts)
        }
        ctx.fill(tile.path)
        if(z>.44)ctx.stroke(tile.path)
      }
      ctx.restore()
    }
    if(z>=.137&&atlas.shoreRaw){
      if(!atlas.shorePaths){
        const s=atlas.shoreRaw
        atlas.shorePaths={
          decks:pathOf(s.decks,true),
          cycle:pathOf(s.cycle),
          links:pathOf(s.link),
          platforms:pathOf(s.platforms.map(p=>p[1]),true)
        }
      }
      const sp=atlas.shorePaths
      ctx.save()
      ctx.globalAlpha=Math.min(1,(z-.137)*6)
      ctx.fillStyle='#243b49';ctx.strokeStyle='#65828f';ctx.lineWidth=1/z
      ctx.fill(sp.decks);ctx.stroke(sp.decks)
      ctx.strokeStyle='#506f70';ctx.lineWidth=Math.max(.85/z,1.45);ctx.stroke(sp.links)
      ctx.strokeStyle='#437475';ctx.lineWidth=Math.max(1.1/z,2.05);ctx.stroke(sp.cycle)
      if(z>=.42){
        ctx.fillStyle='#345f4f';ctx.strokeStyle='#86b5a2';ctx.lineWidth=.9/z
        ctx.fill(sp.platforms);ctx.stroke(sp.platforms)
      }
      ctx.restore()
    }
  }

  // Local street tiles when zoomed in
  if(z>.061){
    ctx.save()
    ctx.strokeStyle='#314b58'
    ctx.lineWidth=Math.max(2.2,.75/z)
    ctx.globalAlpha=Math.min(1,(z-.061)*22)
    const rx=w*.5/z+200,ry=h*.5/z+200
    for(const tile of atlas.streetTiles){
      if(tile.x>vx+rx||tile.x+1400<vx-rx||tile.y>vy+ry||tile.y+1400<vy-ry)continue
      tile.path??=pathOf(tile.raw)
      ctx.stroke(tile.path)
    }
    ctx.restore()
  }

  // 5-tier road & rail hierarchy
  const wide=z>.072?1:.68
  const widths=[.72,.95,1.29,1.62,1.32]
  const minW=[4.5,5.6,7.4,8.5,1.6]
  for(const type of [4,0,1,2,3]){
    const p=atlas.roadPaths[type]
    if(!p)continue
    ctx.strokeStyle=ROAD_COLORS[type]
    ctx.lineWidth=Math.max(wide*widths[type]/z,minW[type])
    if(type===4)ctx.setLineDash([3/z,3/z])
    else ctx.setLineDash([])
    ctx.globalAlpha=type===0?.62:.8
    ctx.stroke(p)
  }
  ctx.globalAlpha=1
  ctx.setLineDash([])

  // Reference branch lines only in compact minimap (main map renders L2S/L2J directly)
  if(opts.compact&&atlas.branches.length){
    const bw=2.4
    for(const b of atlas.branches){
      ctx.lineWidth=(bw+2.6)/z;ctx.strokeStyle='#071720';ctx.stroke(b.path2d)
      ctx.lineWidth=bw/z;ctx.strokeStyle='#2f845e';ctx.stroke(b.path2d)
    }
  }

  ctx.restore()
}

export class City {
  private enabled=true
  detailsVisible=true
  private redraw:()=>void
  private atlas:SeoulAtlas|null=null
  constructor(invalidate:()=>void){
    this.redraw=invalidate
    void loadSeoulAtlas().then(a=>{
      if(a){this.atlas=a;this.redraw()}
    })
  }
  set visible(v:boolean){this.enabled=v;this.redraw()}
  get visible(){return this.enabled}
  get loadedAtlas(){return this.atlas}

  draw(ctx:CanvasRenderingContext2D,v:Viewport,_moving:boolean){
    if(!this.enabled){
      ctx.fillStyle='#0d151e'
      ctx.fillRect(0,0,v.w,v.h)
      return
    }
    if(this.atlas){
      drawAtlasBase(ctx,this.atlas,v.cx,v.cy,v.x,v.y,v.z,v.w,v.h,{details:this.detailsVisible})
      return
    }
    // Lightweight dark background while compressed OSM atlas loads (<100ms)
    ctx.fillStyle='#0f222d'
    ctx.fillRect(0,0,v.w,v.h)
  }

  drawBranchesStops(
    ctx:CanvasRenderingContext2D,
    xy:(p:{x:number;y:number})=>{x:number;y:number},
    z:number,
    inView:(x:number,y:number,pad?:number)=>boolean
  ){
    if(!this.atlas||!this.enabled)return
    const r=Math.max(2.6,Math.min(4.2,z*55))
    for(const br of this.atlas.branches){
      for(let i=1;i<br.stops.length;i++){
        const st=br.stops[i]
        const {x,y}=xy(st)
        if(!inView(x,y,10))continue
        ctx.beginPath()
        ctx.arc(x,y,r+1.2,0,Math.PI*2);ctx.fillStyle='#081822';ctx.fill()
        ctx.beginPath()
        ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle='#3c9c70';ctx.fill()
      }
    }
  }

  drawExits(
    ctx:CanvasRenderingContext2D,
    xy:(p:{x:number;y:number})=>{x:number;y:number},
    z:number,w:number,h:number,
    blocked:Box[]
  ):number{
    if(!this.atlas||!this.enabled||!this.detailsVisible||z<.36)return 0
    let count=0
    ctx.save()
    ctx.font='700 10.5px "Inter Variable",sans-serif'
    ctx.lineWidth=1.2
    ctx.textAlign='center'
    ctx.textBaseline='middle'
    const bh=15.5
    const overlaps=(bx:Box)=>bx[0]<2||bx[1]<2||bx[0]+bx[2]>w-2||bx[1]+bx[3]>h-2||blocked.some(r=>collision(r,bx,2))
    for(const [,gx,gy,ref] of this.atlas.gates){
      const {x,y}=xy({x:gx,y:gy})
      if(x<-20||x>w+20||y<-20||y>h+20)continue
      const bw=Math.max(bh,Math.ceil(ctx.measureText(ref).width)+6)
      let ox=0,oy=0
      if(overlaps([x-bw/2,y-bh/2,bw,bh])){
        let found=false
        for(let j=0;j<16;j++){
          const angle=j*Math.PI/4,len=j>7?30:19
          ox=Math.sin(angle)*len;oy=-Math.cos(angle)*len
          if(!overlaps([x+ox-bw/2,y+oy-bh/2,bw,bh])){found=true;break}
        }
        if(!found)continue
        ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+ox,y+oy)
        ctx.strokeStyle='#dbbc73bf';ctx.stroke()
        ctx.fillStyle='#f4ce8a';ctx.beginPath();ctx.arc(x,y,1.8,0,Math.PI*2);ctx.fill()
      }
      const l=x+ox-bw/2,t=y+oy-bh/2
      ctx.beginPath();ctx.roundRect(l,t,bw,bh,3)
      ctx.fillStyle='#162d36';ctx.fill()
      ctx.strokeStyle='#deba69';ctx.stroke()
      ctx.fillStyle='#ffe39a';ctx.fillText(ref,x+ox,y+oy+.5)
      blocked.push([l-1,t-1,bw+2,bh+2])
      count++
    }
    ctx.restore()
    return count
  }

  drawPlaces(
    ctx:CanvasRenderingContext2D,
    xy:(p:{x:number;y:number})=>{x:number;y:number},
    z:number,w:number,h:number,
    blocked:Box[],
    dotBoxes:Box[],
    fontFamily:string
  ){
    if(!this.atlas||!this.enabled)return
    const prevLabel=new Map<string,[number,number]>()
    const maxAdmitted=Math.max(6,Math.floor(w*h/19000))
    let admitted=0
    const baseSize=w<640?10.5:12
    ctx.save()
    ctx.textAlign='center'
    ctx.textBaseline='middle'
    ctx.lineJoin='round'
    for(const [kind,px,py,label,heading=0] of this.atlas.places){
      const cfg=PLACE_SETTINGS[kind]
      if(!cfg||z<cfg[0])continue
      if(z<.042&&kind!=='han'&&kind!=='span'&&!MAJOR_LANDMARKS.has(label))continue
      if(admitted>=maxAdmitted)break
      const {x,y}=xy({x:px,y:py})
      if(x<16||y<18||x>w-16||y>h-16)continue
      const prior=prevLabel.get(label)
      if(prior&&Math.hypot(x-prior[0],y-prior[1])<(kind==='han'?260:185))continue
      const text=kind==='han'?'한  강':kind==='peak'?'△ '+label:label
      const angle=kind==='han'?0:heading
      const fs=Math.max(9.5,baseSize*cfg[2])
      ctx.font='500 '+fs+'px '+fontFamily
      const cos=Math.abs(Math.cos(angle)),sin=Math.abs(Math.sin(angle))
      const tw=ctx.measureText(text).width+8
      const bw=cos*tw+sin*fs+6,bh=sin*tw+cos*fs+6
      const box:Box=[x-bw/2,y-bh/2,bw,bh]
      if(blocked.some(r=>collision(r,box,4))||dotBoxes.some(r=>collision(r,box,3)))continue
      ctx.save()
      ctx.translate(x,y)
      ctx.rotate(angle)
      ctx.strokeStyle=kind==='han'?'#12425c':'#0e232d'
      ctx.lineWidth=2.8
      ctx.strokeText(text,0,0)
      ctx.fillStyle=cfg[1]
      ctx.fillText(text,0,0)
      ctx.restore()
      blocked.push(box)
      prevLabel.set(label,[x,y])
      admitted++
    }
    ctx.restore()
  }
}
