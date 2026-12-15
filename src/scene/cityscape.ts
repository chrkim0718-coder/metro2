import * as T from 'three'
import {unzip} from '../city.ts'
import {Clearance} from './clearance.ts'
import {Batch,random,PI,tint} from './geometry.ts'
import {canvasMap,type LightMode, type Surfaces} from './materials.ts'
import {buildSeoulLandmarks} from './landmarks.ts'
import {SeoulCorridor} from './riverside-seoul.ts'
import type {Course} from '../course.ts'

type Block=[x:number,z:number,w:number,l:number,angle:number,height:number]
const tile=176
const key=(i:number,j:number)=>i+','+j

let cachedBuildings:Promise<Map<string,Block[]>>|undefined
async function parseBuildings(){
  const arr:Block[]=JSON.parse(new TextDecoder().decode(await unzip('/data/seoul-buildings.bin')))
  const all=new Map<string,Block[]>()
  for(const b of arr){
    const k=key(Math.floor(b[0]/tile),Math.floor(b[1]/tile))
    if(!all.has(k))all.set(k,[])
    all.get(k)!.push(b)
  }
  return all
}

let cachedSky:Promise<[...Block,number][]>|undefined
async function parseSky(){
  return JSON.parse(new TextDecoder().decode(await unzip('/data/seoul-sky.bin')))
}
// Pane limits in pixels within each 627 px source module. The window
// openings, balcony parapets and office spandrels are different on every
// sheet. Keep four-by-four alternatives for occupancy and curtain colour.
const panes=[
  {x:[[58,112],[118,170],[316,369],[374,438],[445,500]],y:[[90,131],[269,313],[450,497]]},
  {x:[[67,124],[130,183],[358,385],[393,425],[431,481],[488,524]],y:[[81,129],[266,311],[450,497]]},
  {x:[[46,107],[113,171],[188,242],[249,305],[324,377],[383,440],[458,512],[520,579]],y:[[42,128],[219,305],[399,485],[581,623]]},
  {x:[[7,59],[66,118],[125,177],[185,242],[249,311],[318,372],[379,431],[439,496],[505,557],[565,620]],y:[[23,116],[152,244],[278,369],[403,498],[533,621]]}
]
function windowLight(n:number){
  const rng=random(n+8191),layout=panes[n]
  const map=canvasMap(1024,1024,p=>{
    p.fillStyle='#000';p.fillRect(0,0,1024,1024)
    for(let y=0;y<4;y++)for(let x=0;x<4;x++){
      p.save();p.translate(x*256,y*256);p.scale(256/(.494*1254),256/(.494*1254));p.translate(-3.762,-3.762)
      for(const [a,b] of layout.y){
        let occupied=false,tone=''
        for(const [i,[l,r]] of layout.x.entries()){
          if(i===0||i%2===0||rng()<.31){
            occupied=rng()<(n>1?.39:.57)
            tone=n>1?(rng()<.31?'#ffda94':'#c5dfef'):(rng()<.28?'#e4eff8':'#ffd28a')
          }
          if(!occupied)continue
          const height=b-a
          const shade=rng()>.78?rng()*.57*height:0
          const glow=p.createLinearGradient(0,a,0,b)
          glow.addColorStop(0,tone);glow.addColorStop(.5,tone+'df');glow.addColorStop(1,tone+'79')
          p.globalAlpha=.47+rng()*.5
          p.fillStyle=glow;p.fillRect(l,a+shade,r-l,height-shade)
          p.fillStyle=tone+'63';p.fillRect(l,a,r-l,shade)
          if(n<2&&rng()>.32){
            for(let j=0;j<6;j++){p.fillStyle='#44271044';p.fillRect(l+j*(r-l)/6,a,3,height)}
          }
          if(n>=2&&shade<4){p.fillStyle='#fcfffc';p.fillRect(l+7,a+14,r-l-14,3)}
          if(i%3===1&&rng()>.58){p.fillStyle='#151921b3';p.fillRect(l+3,b-height*.27,(r-l)*.53,height*.27)}
        }
      }
      p.restore()
    }
  })
  map.wrapS=map.wrapT=T.RepeatWrapping
  return map
}
export function facade(kit:Surfaces,n:number,mode:LightMode){
  const id='facade'+n+mode
  if(kit.has(id))return id
  const night=mode==='night',day=mode==='day'
  const tex=kit.facades
  const lit=day?undefined:kit.keep(windowLight(n))
  const mat=new T.MeshStandardMaterial({map:tex,roughness:n===3?.21:.74,metalness:n===3?.42:.06})
  if(lit){mat.emissiveMap=lit;mat.emissive.set(0xfff8ec);mat.emissiveIntensity=night?1.26:.47}
  // The four regions differ only by uniforms. Share the GL program.
  mat.customProgramCacheKey=()=> 'city-uv3'
  mat.onBeforeCompile=shader=>{
    shader.uniforms.region={value:new T.Vector2((n%2)*.5,n<2?.5:0)}
    shader.uniforms.moduleSize={value:new T.Vector2(n===3?12:10,n===3?12.8:9.6)}
    shader.vertexShader='uniform vec2 moduleSize;\n'+shader.vertexShader.replace('#include <uv_vertex>',`
      #include <uv_vertex>
      #ifdef USE_INSTANCING
        vec2 scale=vec2(abs(normal.x)>.4 ? length(instanceMatrix[2].xyz) : length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz));
        vMapUv=uv*max(vec2(1.),floor(scale/moduleSize+.45));
        vec2 buildingSeed=fract(instanceMatrix[3].xz*vec2(.17317,.0912));
        if(buildingSeed.y>.5)vMapUv.x=-vMapUv.x;
        #ifdef USE_EMISSIVEMAP
          vEmissiveMapUv=(vMapUv+floor(buildingSeed*4.))*.25;
        #endif
      #endif
    `)
    shader.fragmentShader='uniform vec2 region;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      vec2 uvRect=region+.003+fract(vMapUv)*.494;
      vec4 building=textureGrad(map,uvRect,dFdx(vMapUv)*.494,dFdy(vMapUv)*.494);
      diffuseColor*=building;
    `)
  }
  return kit.set(id,mat)
}
export class Skyline{
  private all=new Map<string,Block[]>()
  private distant:[...Block,number][]=[]
  private horizon?:Batch
  private farKey=''
  private built=new Map<string,Batch>()
  private last=''
  private scene:T.Scene
  private kit:Surfaces
  private c:Course
  private floor?:T.Mesh
  private envelope!:Clearance
  private landmarks?:Batch
  private landmarkMode=''
  private corridor?:SeoulCorridor
  private loading=false
  private disposed=false
  constructor(scene:T.Scene,kit:Surfaces,c:Course){this.scene=scene;this.kit=kit;this.c=c}
  async load(){
    if(this.all.size||!this.c.track.zones.some(z=>!z[1]))return
    this.loading=true
    this.envelope=new Clearance(this.c)
    this.corridor=new SeoulCorridor(this.scene,this.kit,this.c,this.envelope)
    const [all,sky]=await Promise.all([cachedBuildings??=parseBuildings(),cachedSky??=parseSky(),this.corridor.load(),this.kit.loadFacades()])
    if(this.disposed)return
    this.all=all
    this.distant=sky
  }
  prepare(mode:LightMode){
    if(!this.all.size)return
    if(!this.floor){
      const urbanTex=canvasMap(1024,1024,(p,w,h)=>{
        const r=random(90210)
        // Base weathered urban concrete/asphalt tone
        p.fillStyle='#686d6b';p.fillRect(0,0,w,h)
        // City block lots with varied concrete/paving shades
        const cell=128
        for(let gy=0;gy<h;gy+=cell){
          for(let gx=0;gx<w;gx+=cell){
            const tones=['#737773','#6a6e6c','#7c7e79','#636869','#6f746f']
            p.fillStyle=tones[Math.floor(r()*tones.length)]
            p.fillRect(gx+10,gy+10,cell-20,cell-20)
            // Subtle sidewalk rim around each block
            p.strokeStyle='#888c88'
            p.lineWidth=3
            p.strokeRect(gx+11,gy+11,cell-22,cell-22)
            // Occasional small urban pocket park / green courtyard
            if(r()<0.18){
              p.fillStyle='#566953'
              p.fillRect(gx+22,gy+22,cell-44,cell-44)
            }else if(r()<0.45){
              // Inner courtyard / parking lot subdivision
              p.fillStyle='#5c6164'
              p.fillRect(gx+20,gy+20,(cell-40)*0.55,(cell-40)*0.48)
            }
          }
        }
        // Secondary neighborhood streets (asphalt)
        p.fillStyle='#43484e'
        for(let g=0;g<w;g+=cell){
          p.fillRect(g-9,0,18,h)
          p.fillRect(0,g-9,w,18)
        }
        // Subtle dashed lane lines on local streets
        p.strokeStyle='rgba(215,218,212,0.35)'
        p.lineWidth=1.5
        p.setLineDash([8,10])
        for(let g=0;g<w;g+=cell){
          p.beginPath();p.moveTo(g,0);p.lineTo(g,h);p.stroke()
          p.beginPath();p.moveTo(0,g);p.lineTo(w,g);p.stroke()
        }
        p.setLineDash([])
        // Fine asphalt/concrete surface grain so ground never looks flat
        for(let k=0;k<22000;k++){
          const x=r()*w,y=r()*h,s=1+r()*2.5
          p.fillStyle=r()>0.5?'rgba(255,255,255,0.045)':'rgba(0,0,0,0.055)'
          p.fillRect(x,y,s,s)
        }
      })
      urbanTex.wrapS=urbanTex.wrapT=T.RepeatWrapping
      urbanTex.anisotropy=8
      this.kit.keep(urbanTex)
      const floorMat=new T.MeshStandardMaterial({map:urbanTex,color:0xdce0dd,roughness:.94,metalness:.02})
      // 한강 수면 구간 + 터널 진출입 램프(절토부)를 셰이더에서 정확히 오려내어
      // 지면을 항상 y=1.12m에 고정 (건물 공중부양 및 터널 관통 완전 차단)
      const cutouts:{cx:number;cz:number;dx:number;dz:number;halfLen:number;halfW:number}[]=[]
      for(const [a,b] of this.c.track.water??[]){
        const mid=(a+b)*.5,f=this.c.frame(mid)
        cutouts.push({cx:f.x,cz:f.z,dx:f.dx,dz:f.dz,halfLen:Math.max(200,(b-a-120)*.5),halfW:2400})
      }
      for(let idx=1;idx<this.c.track.zones.length;idx++){
        if(this.c.track.zones[idx][1]===this.c.track.zones[idx-1][1])continue
        const pd=this.c.track.zones[idx][0]
        // 포털 주변 ±220m를 55m 단위 슬롯으로 오려내어 곡선 램프도 완벽 추적
        for(let off=-190;off<=190;off+=55){
          const f=this.c.frame(pd+off)
          cutouts.push({cx:f.x,cz:f.z,dx:f.dx,dz:f.dz,halfLen:34,halfW:9.5})
        }
      }
      const cutConds=cutouts.map(r=>
        `if(abs((xz.x-(${r.cx.toFixed(2)}))*(${r.dx.toFixed(5)})+(xz.y-(${r.cz.toFixed(2)}))*(${r.dz.toFixed(5)}))<${r.halfLen.toFixed(2)}&&abs((xz.x-(${r.cx.toFixed(2)}))*(${(-r.dz).toFixed(5)})+(xz.y-(${r.cz.toFixed(2)}))*(${r.dx.toFixed(5)}))<${r.halfW.toFixed(2)})discard;`
      ).join('\n')
      // 월드 좌표 UV 매핑 + 다중 스케일 노이즈로 자연스러운 도시 지면 유지 (열차 이동 시 미끄러짐 방지)
      floorMat.onBeforeCompile=shader=>{
        shader.vertexShader='varying vec3 vTerrainPos;\n'+shader.vertexShader.replace('#include <worldpos_vertex>',`
          #include <worldpos_vertex>
          vTerrainPos=(modelMatrix*vec4(transformed,1.0)).xyz;
        `)
        shader.fragmentShader='varying vec3 vTerrainPos;\n'+`
          float tHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
          float tNoise(vec2 p){
            vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
            return mix(mix(tHash(i),tHash(i+vec2(1,0)),f.x),mix(tHash(i+vec2(0,1)),tHash(i+vec2(1,1)),f.x),f.y);
          }
        `+shader.fragmentShader.replace('#include <map_fragment>',`
          vec2 xzCut=vTerrainPos.xz;
          {vec2 xz=xzCut;\n${cutConds}\n}
          vec2 worldUv=vTerrainPos.xz/160.0;
          vec4 sampledDiffuseColor=texture2D(map,worldUv);
          diffuseColor*=sampledDiffuseColor;
        `).replace('#include <color_fragment>',`
          #include <color_fragment>
          vec2 xz=vTerrainPos.xz;
          float n256=tNoise(xz/256.0);
          float n48=tNoise(xz/48.0);
          float turnedA=tNoise(vec2(xz.x+xz.y*2.0,xz.x*2.0-xz.y)/512.0);
          float tone=1.0+(n256-0.5)*0.24+(n48-0.5)*0.16;
          diffuseColor.rgb*=tone;
          float greenPatch=smoothstep(0.58,0.82,turnedA)*0.22;
          diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(0.86,0.95,0.82),greenPatch);
        `)
      }
      this.floor=new T.Mesh(new T.PlaneGeometry(4200,4200),floorMat)
      this.floor.rotation.x=-PI/2;this.floor.visible=false;this.scene.add(this.floor)
    }
    const sample=new Batch(this.c,this.kit,'Facade materials')
    for(let n=0;n<4;n++)sample.block(facade(this.kit,n,mode),0,0,0,1,1,1)
    sample.group.visible=false
    this.scene.add(sample.finish().group)
    return sample
  }
  private inHanRiver(x:number, z:number){
    const spans=this.c.track.water
    if(!spans?.length)return false
    for(const [a,b] of spans){
      const mid=(a+b)*.5, half=(b-a)*.46
      const f=this.c.frame(mid)
      const along=(x-f.x)*f.dx+(z-f.z)*f.dz
      const side=Math.abs((x-f.x)*(-f.dz)+(z-f.z)*f.dx)
      if(Math.abs(along)<half&&side<1800)return true
    }
    return false
  }
  private distanceBlocks(cx:number,cz:number,mode:LightMode){
    const k=key(Math.floor(cx/580),Math.floor(cz/580))+mode
    if(k===this.farKey)return
    this.farKey=k
    this.horizon?.dispose()
    const b=this.horizon=new Batch(this.c,this.kit,'Seoul skyline')
    for(const [x,y,w,l,azimuth,h,ground] of this.distant){
      if(h<24||(x-cx)**2+(y-cz)**2>4200**2)continue
      const id=facade(this.kit,h>34?3:h>17?2:h>10?1:0,mode)
      const ink=(Math.imul(x,43271)^Math.imul(y,41293))>>>0
      const colors=[0xedeef1,0xcac1b5,0xe2d6c9,0xbcb8aa,0xbac2c5]
      const bottom=Math.max(ground-4,this.envelope.floor(x,y,w,l,azimuth*.001))
      const high=ground+h
      if(high>bottom+.18)b.block(id,x,(high+bottom)*.5,y,w,high-bottom,l,tint(colors[ink%colors.length],.72+(ink%250)*.001),-azimuth*.001)
    }
    this.scene.add(b.finish().group)
    this.horizon.group.traverse(o=>{o.castShadow=false;o.receiveShadow=false})
  }
  update(d:number,mode:LightMode){
    if(!this.all.size){
      if(!this.loading&&!this.disposed&&this.c.track.zones.some(z=>!z[1])){
        const nearSurface=!this.c.tunnel(d)||!this.c.tunnel(d+900)||!this.c.tunnel(d-900)
        if(nearSurface){
          void this.load().then(()=>{
            if(this.disposed)return
            this.prepare(mode)?.dispose()
            this.last=''
            this.farKey=''
          }).catch(err=>{
            this.loading=false
            console.warn('도시 경관 데이터를 불러오지 못했습니다',err)
          })
        }
      }
      return
    }
    const p=this.c.frame(d)
    const i=Math.floor(p.x/tile),j=Math.floor(p.z/tile)
    const active=!this.c.tunnel(d)||!this.c.tunnel(d+335)||!this.c.tunnel(d-335)
    const inDeepTunnel=this.c.tunnel(d)&&this.c.tunnel(d+25)&&this.c.tunnel(d-25)
    const surfaceVisible=active&&!inDeepTunnel
    if(active){
      this.distanceBlocks(p.x,p.z,mode)
      if(this.landmarkMode!==mode){
        this.landmarks?.dispose()
        this.landmarks=buildSeoulLandmarks(this.c,this.kit,mode)
        this.scene.add(this.landmarks.group)
        this.landmarkMode=mode
      }
    }
    this.corridor?.update(p.x,p.z,mode,surfaceVisible)
    if(this.horizon)this.horizon.group.visible=surfaceVisible
    if(this.landmarks)this.landmarks.group.visible=surfaceVisible
    const floorY=1.12
    if(this.floor){
      this.floor.position.set(p.x,floorY,p.z)
      this.floor.visible=surfaceVisible
    }
    for(const b of this.built.values())b.group.visible=surfaceVisible
    const k=key(i,j)+mode+active
    if(k===this.last)return
    if(!this.last.includes(mode)){
      for(const b of this.built.values())b.dispose()
      this.built.clear()
    }
    this.last=k
    const need=new Set<string>()
    if(active){
      this.floor!.position.set(p.x,floorY,p.z)
      for(let a=i-3;a<=i+3;a++)for(let z=j-3;z<=j+3;z++){
        const id=key(a,z)
        need.add(id)
        if(this.built.has(id))continue
        const buildings=this.all.get(id)
        const b=new Batch(this.c,this.kit,'City '+id)
        const rng=random(a*27217+z*19183)
        const datum=buildings?.length?this.ground((a+.5)*tile,(z+.5)*tile):1.1
        if(buildings)for(const [x,y,w,l,yaw,height] of buildings){
          if(this.inHanRiver(x,y))continue
          const h=height||20
          const type=h<=12?0:h<22?1:h<42?2:3
          const low=this.envelope.floor(x,y,w+.2,l+.23,yaw*.001)
          if(low>datum+1.5)continue
          const paint=tint([0xdbe0e3,0xeef1f2,0xd8d3c8,0xe6dfd6][rng()*4|0],.72+rng()*.28)
          const bottom=Math.max(datum,low),top=h+datum
          const rot=-yaw*.001
          if(top<bottom+.2)continue
          // 저층 상가/로비 포디움 (중·고층 건물)
          const hasPodium=h>=22&&w>=11&&l>=11&&bottom<=datum+1
          const bodyBottom=hasPodium?bottom+4.2:bottom
          if(hasPodium&&top>bodyBottom+4){
            b.block('base',x,bottom+2.1,y,w+.6,4.2,l+.6,0x3c434a,rot)
            b.block('base',x,bottom+4.3,y,w+.8,.28,l+.8,0x7d848a,rot)
          }
          if(top>bodyBottom+.2){
            b.block(facade(this.kit,type,mode),x,(top+bodyBottom)*.5,y,w,top-bodyBottom,l,paint,rot)
          }
          // 옥상 파라펫 및 옥탑 기계실/냉각탑 디테일
          b.block('base',x,top+.18,y,w+.35,.36,l+.35,0x7a7f84,rot)
          if(h>=15&&w>6&&l>6){
            const pw=Math.min(5.5,w*.34),pl=Math.min(5.5,l*.42),ph=1.6+(rng()*1.8)
            b.block('base',x,top+.36+ph*.5,y,pw,ph,pl,0x8f9499,rot)
            if(h>=32&&w>10&&l>10){
              b.block('steel',x+pw*.25,top+.36+ph+.5,y,pw*.4,1.0,pl*.4,0x646a70,rot)
            }
          }
        }
        this.built.set(id,b.finish());this.scene.add(b.group)
      }
    }
    if(this.floor)this.floor.visible=surfaceVisible
    for(const [key,b] of this.built)if(!need.has(key)){b.dispose();this.built.delete(key)}
  }
  private ground(x:number,y:number){
    let best=Infinity,h=0
    for(const p of this.c.track.path){
      const r=(p[0]-x)**2+(p[1]-y)**2
      if(r<best){best=r;h=this.c.surfaceLevel(p[2])}
    }
    return h-.4
  }
  dispose(){
    this.disposed=true
    this.horizon?.dispose()
    this.landmarks?.dispose()
    this.corridor?.dispose()
    for(const b of this.built.values())b.dispose()
    if(this.floor){this.floor.removeFromParent();this.floor.geometry.dispose();(this.floor.material as T.Material).dispose()}
  }
}
