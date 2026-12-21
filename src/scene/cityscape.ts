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
export function facade(kit:Surfaces,n:number,mode:LightMode){
  const id='facade'+n+mode
  if(kit.has(id))return id
  const night=mode==='night',dusk=mode==='dusk'
  const isOffice=n===3,isApt=n===1||n===2
  const bayW=isOffice?2.35:isApt?2.75:2.6
  const floorH=isOffice?3.65:isApt?3.0:3.15
  const skyTintHex=night?0x182744:dusk?0xdc9a6c:0xb8d4ec
  const sunTintHex=night?0x6f84b8:dusk?0xffa85c:0xfff4de
  const nightLevel=night?1.0:dusk?0.48:0.0
  const mat=new T.MeshStandardMaterial({
    roughness:isOffice?.22:.72,
    metalness:isOffice?.44:.08,
  })
  mat.customProgramCacheKey=()=>`seoul-proc-facade-v1-${n}-${mode}`
  mat.onBeforeCompile=shader=>{
    shader.uniforms.uBaySize={value:new T.Vector2(bayW,floorH)}
    shader.uniforms.uSkyTint={value:new T.Color(skyTintHex)}
    shader.uniforms.uSunTint={value:new T.Color(sunTintHex)}
    shader.uniforms.uNight={value:nightLevel}
    shader.uniforms.uSnow=kit.weatherUniforms.uSnow
    shader.uniforms.uWet=kit.weatherUniforms.uWet
    shader.vertexShader=`uniform vec2 uBaySize;varying vec2 vBayUv;varying float vBldId;varying float vRelY;varying vec3 vWPos;varying vec3 vWNorm;\n`+shader.vertexShader
      .replace('#include <begin_vertex>',`
        #include <begin_vertex>
        vRelY=position.y+.5;
        vec4 wp=vec4(position,1.);
        mat3 wnMat=mat3(modelMatrix);
        vec2 fScale=vec2(12.,24.);
        vBldId=17.;
        #ifdef USE_INSTANCING
          fScale=vec2(abs(objectNormal.x)>.4 ? length(instanceMatrix[2].xyz) : length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz));
          vBldId=floor(fract(sin(dot(instanceMatrix[3].xz,vec2(12.9898,78.233)))*43758.5453)*256.);
          wp=instanceMatrix*wp;
          wnMat=mat3(modelMatrix)*mat3(instanceMatrix);
        #endif
        vBayUv=uv*max(vec2(1.),floor(fScale/uBaySize+.5));
        vWPos=(modelMatrix*wp).xyz;
        vWNorm=normalize(wnMat*objectNormal);
      `)
    shader.fragmentShader=`
      uniform vec3 uSkyTint;
      uniform vec3 uSunTint;
      uniform float uNight;
      uniform float uSnow;
      uniform float uWet;
      varying vec2 vBayUv;
      varying float vBldId;
      varying float vRelY;
      varying vec3 vWPos;
      varying vec3 vWNorm;
      float fHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float fNoise(vec2 p){
        vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(fHash(i),fHash(i+vec2(1.,0.)),f.x),mix(fHash(i+vec2(0.,1.)),fHash(i+vec2(1.,1.)),f.x),f.y);
      }
      float fBand(float x,float a,float b,float w){return smoothstep(a-w,a+w,x)*(1.-smoothstep(b-w,b+w,x));}
    \n`+shader.fragmentShader
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        vec3 fN=normalize(vWNorm);
        vec3 fV=normalize(cameraPosition-vWPos);
        vec3 fEmit=vec3(0.);
        float fGlassOut=0.;
        if(fN.y>.72){
          // Flat rooftop surface with subtle concrete variation and snow cover
          float rn=fNoise(vWPos.xz*.14);
          diffuseColor.rgb*=mix(.62,.78,rn);
          if(uSnow>.01){
            diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.91,.95,.99),uSnow*(.72+.22*rn));
          }
        }else{
          vec2 uvB=vBayUv;
          vec2 deriv=fwidth(uvB);
          float fuzz=max(deriv.x,deriv.y);
          float near=1.-smoothstep(.11,.58,fuzz);
          vec2 aa=clamp(.52*deriv,.004,.44);
          vec2 cell=floor(uvB),f=fract(uvB);
          float id=vBldId;
          float scheme=fHash(vec2(id,57.));
          float panel=fHash(vec2(id,floor(cell.x/3.)));
          float suite=fHash(vec2(floor(cell.x/${isOffice?'4.':'2.'})+id*7.,cell.y));
          float seed=fHash(cell+vec2(id*3.1,1.7));
          float floorTint=fHash(vec2(id,cell.y));

          // Concrete wall panels, joints, slab overhangs & subtle Korean apartment side accent bands
          vec3 wall=diffuseColor.rgb;
          float sideBand=step(.82,panel);
          vec3 accent=mix(vec3(.62,.68,.74),vec3(.82,.72,.61),scheme);
          wall*=mix(vec3(1.),accent,sideBand*.65);
          float joint=1.-smoothstep(.006,.014+aa.x,min(f.x,1.-f.x));
          float slab=1.-smoothstep(.011,.028+aa.y,min(f.y,1.-f.y));
          wall*=1.-near*(.13*joint+.18*slab);
          wall*=.95+.08*fNoise(vWPos.xz*.18+vWPos.y*.03);
          wall*=mix(.74,1.,smoothstep(0.,.14,vRelY));

          bool isStair=${isApt?'(panel<.16)':'false'};
          float margin=${isOffice?'.032':'(isStair?.28:(.088))'};
          float sill=${isOffice?'.055':'(isStair?.36:mix(.12,.26,step(.74,panel)))'};
          float head=${isOffice?'.845':'.895'};
          float glass=fBand(f.x,margin,1.-margin,aa.x)*fBand(f.y,sill,head,aa.y);
          float target=(1.-2.*margin)*(head-sill);
          vec2 q=(f-vec2(margin,sill))/max(vec2(.05),vec2(1.-margin*2.,head-sill));

          // Anodized window mullions & spandrel banding
          float rail=fBand(q.x,.488,.512,aa.x);
          ${isApt?`
          if(!isStair){
            if(mod(cell.x,3.)<1.)rail=max(rail,fBand(q.x,.22,.246,aa.x));
            rail=max(rail,.9*fBand(q.y,.30,.335,aa.y));
          }
          `:''}
          ${isOffice?`
          float banding=fBand(f.y,.855,.98,aa.y);
          wall=mix(wall,wall*vec3(.48,.56,.64),.86*banding);
          wall*=.84+.15*floorTint;
          rail*=.25;
          `:''}

          vec3 reveal=wall;
          float recess=fBand(f.x,margin-.026,1.-margin+.026,aa.x)*fBand(f.y,sill-.028,head+.03,aa.y);
          reveal*=1.-.42*clamp(recess-glass,0.,1.)*near;
          float glassF=mix(glass*(1.-.94*rail),target*.93,smoothstep(.24,.90,fuzz));
          fGlassOut=glassF;

          // 1-step raycast 3D interior room mapping (ceiling, side walls, curtains, blinds, furniture)
          vec2 ray=-vec2(dot(fV,vec3(fN.z,0.,-fN.x)),fV.y)/max(.11,dot(fN,fV));
          ray.x*=${isOffice?'1.85':'.88'};
          vec2 hit=(step(vec2(0.),ray)-q)/(sign(ray+1e-6)*max(vec2(.001),abs(ray)));
          float back=.45+.25*suite;
          float toWall=max(0.,min(back,min(hit.x,hit.y)));
          vec2 room=q+ray*toWall;
          float ceiling=smoothstep(.91,1.,room.y);
          float sideW=smoothstep(.40,.50,abs(room.x-.5));
          float curtains=step(.62,suite)*smoothstep(.08,.42,abs(q.x-.5)+seed*.12);
          float blind=fBand(q.y,.42+.56*seed,1.,aa.y)*step(.50,floorTint);
          float slats=.5+.5*cos(68.*q.y);
          float furn=fBand(room.x,.19,.71,.02)*(1.-smoothstep(.18,.23,room.y));
          float rShadow=mix(1.,.66,sideW)*mix(1.,.78,furn)*(.68+.32*smoothstep(0.,.23,1.-q.y));

          vec3 inner=mix(vec3(.13,.17,.22),vec3(.36,.35,.33),seed*.44);
          inner*=mix(.82,1.16,floorTint)*mix(1.,rShadow,near);
          inner=mix(inner,vec3(.55,.52,.47),near*curtains*.74);
          inner=mix(inner,vec3(.44,.45,.44),near*blind*(.52+.22*slats*near));

          // Sky + urban canyon Fresnel glass reflection
          vec3 R=normalize(reflect(-fV,fN)+vec3(.018*(seed-.5),.016*(floorTint-.5),.004));
          float upper=smoothstep(-.10,.30,R.y);
          float canyon=step(R.y,.12*fNoise(vec2(floor(atan(R.z,R.x)*14.),id))-.02);
          vec3 reflSky=mix(uSkyTint*.65,uSkyTint*1.12,upper);
          reflSky=mix(reflSky,vec3(.20,.26,.32),canyon*.68);
          float fres=pow(1.-clamp(dot(fN,fV),0.,1.),3.0);
          float tinting=${isOffice?'.62':'.34'};
          vec3 glazing=mix(inner,reflSky,clamp(tinting+.42*fres+.28*upper,0.,1.));
          glazing*=.92+.12*panel;

          vec3 anodised=mix(vec3(.35,.36,.38),vec3(.76,.74,.69),scheme);
          reveal=mix(reveal,anodised,rail*glass*near);
          wall=mix(reveal,glazing,glassF);
          wall*=1.-near*.19*smoothstep(.75,.97,f.y);
          diffuseColor.rgb=wall;

          // Interior occupancy glow at dusk/night + sky/sun grazing sheen
          float occ=smoothstep(${isOffice?'.76':'.84'},.995,suite)*(.55+.45*seed);
          float glow=occ*(.32+.42*ceiling+.30*room.y)*uNight;
          vec3 warmth=mix(vec3(1.,.64,.28),vec3(.84,.90,1.),smoothstep(.45,.95,seed));
          float high=smoothstep(12.,85.,vWPos.y);
          fEmit=glassF*(glazing*glazing*(.06+.12*high+.10*fres)*(1.-.5*uNight)+warmth*glow*1.65);
        }
      `)
      .replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        roughnessFactor=mix(roughnessFactor,.16,fGlassOut);
        if(uWet>.01&&fN.y<.72)roughnessFactor=mix(roughnessFactor,.32,uWet*.45);
      `)
      .replace('#include <emissivemap_fragment>',`
        #include <emissivemap_fragment>
        totalEmissiveRadiance+=fEmit;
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
  private snowUniform={value:0}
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
        p.fillStyle='#686d6b';p.fillRect(0,0,w,h)
        const cell=128
        for(let gy=0;gy<h;gy+=cell){
          for(let gx=0;gx<w;gx+=cell){
            const tones=['#737773','#6a6e6c','#7c7e79','#636869','#6f746f']
            p.fillStyle=tones[Math.floor(r()*tones.length)]
            p.fillRect(gx+10,gy+10,cell-20,cell-20)
            p.strokeStyle='#888c88'
            p.lineWidth=3
            p.strokeRect(gx+11,gy+11,cell-22,cell-22)
            if(r()<0.18){
              p.fillStyle='#566953'
              p.fillRect(gx+22,gy+22,cell-44,cell-44)
            }else if(r()<0.45){
              p.fillStyle='#5c6164'
              p.fillRect(gx+20,gy+20,(cell-40)*0.55,(cell-40)*0.48)
            }
          }
        }
        p.fillStyle='#43484e'
        for(let g=0;g<w;g+=cell){
          p.fillRect(g-9,0,18,h)
          p.fillRect(0,g-9,w,18)
        }
        p.strokeStyle='rgba(215,218,212,0.35)'
        p.lineWidth=1.5
        p.setLineDash([8,10])
        for(let g=0;g<w;g+=cell){
          p.beginPath();p.moveTo(g,0);p.lineTo(g,h);p.stroke()
          p.beginPath();p.moveTo(0,g);p.lineTo(w,g);p.stroke()
        }
        p.setLineDash([])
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
      const cutouts:{cx:number;cz:number;dx:number;dz:number;halfLen:number;halfW:number}[]=[]
      for(const [a,b] of this.c.track.water??[]){
        const mid=(a+b)*.5,f=this.c.frame(mid)
        cutouts.push({cx:f.x,cz:f.z,dx:f.dx,dz:f.dz,halfLen:Math.max(200,(b-a-120)*.5),halfW:2400})
      }
      for(let idx=1;idx<this.c.track.zones.length;idx++){
        if(this.c.track.zones[idx][1]===this.c.track.zones[idx-1][1])continue
        const pd=this.c.track.zones[idx][0]
        for(let off=-190;off<=190;off+=55){
          const f=this.c.frame(pd+off)
          cutouts.push({cx:f.x,cz:f.z,dx:f.dx,dz:f.dz,halfLen:34,halfW:9.5})
        }
      }
      const cutConds=cutouts.map(r=>
        `if(abs((xz.x-(${r.cx.toFixed(2)}))*(${r.dx.toFixed(5)})+(xz.y-(${r.cz.toFixed(2)}))*(${r.dz.toFixed(5)}))<${r.halfLen.toFixed(2)}&&abs((xz.x-(${r.cx.toFixed(2)}))*(${(-r.dz).toFixed(5)})+(xz.y-(${r.cz.toFixed(2)}))*(${r.dx.toFixed(5)}))<${r.halfW.toFixed(2)})discard;`
      ).join('\n')
      floorMat.onBeforeCompile=shader=>{
        shader.uniforms.uSnowCover=this.snowUniform
        shader.vertexShader='varying vec3 vTerrainPos;\n'+shader.vertexShader.replace('#include <worldpos_vertex>',`
          #include <worldpos_vertex>
          vTerrainPos=(modelMatrix*vec4(transformed,1.0)).xyz;
        `)
        shader.fragmentShader='uniform float uSnowCover;\nvarying vec3 vTerrainPos;\n'+`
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
          float n8=tNoise(xz/8.0);
          float turnedA=tNoise(vec2(xz.x+xz.y*2.0,xz.x*2.0-xz.y)/512.0);
          float tone=1.0+(n256-0.5)*0.24+(n48-0.5)*0.16;
          diffuseColor.rgb*=tone;
          float greenPatch=smoothstep(0.58,0.82,turnedA)*0.22;
          diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(0.86,0.95,0.82),greenPatch);
          if(uSnowCover>0.01){
            float snowDrift=smoothstep(0.26,0.76,n48*0.62+n8*0.38);
            float luma=dot(diffuseColor.rgb,vec3(0.299,0.587,0.114));
            float roadMask=smoothstep(0.18,0.34,luma);
            float snowAmt=uSnowCover*(0.44+0.50*snowDrift)*(0.38+0.62*roadMask);
            diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.84,0.88,0.94),clamp(snowAmt,0.0,0.88));
          }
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
      const mid=(a+b)*.5, half=Math.max(200,(b-a-120)*.5)+12
      const f=this.c.frame(mid)
      const along=(x-f.x)*f.dx+(z-f.z)*f.dz
      const side=Math.abs((x-f.x)*(-f.dz)+(z-f.z)*f.dx)
      if(Math.abs(along)<half&&side<2400)return true
    }
    return false
  }
  private distanceBlocks(cx:number,cz:number,mode:LightMode){
    const k=key(Math.floor(cx/580),Math.floor(cz/580))+mode
    if(k===this.farKey)return
    this.farKey=k
    this.horizon?.dispose()
    const b=this.horizon=new Batch(this.c,this.kit,'Seoul skyline')
    const night=mode==='night'||mode==='dusk'
    for(const [x,y,w,l,azimuth,h,ground] of this.distant){
      if(h<24||(x-cx)**2+(y-cz)**2>4200**2)continue
      if(this.inHanRiver(x,y))continue
      const low=this.envelope.floor(x,y,w+1.5,l+1.5,azimuth*.001)
      if(low>ground+1.5)continue
      const id=facade(this.kit,h>34?3:h>17?2:h>10?1:0,mode)
      const ink=(Math.imul(x,43271)^Math.imul(y,41293))>>>0
      const colors=[0xedeef1,0xcac1b5,0xe2d6c9,0xbcb8aa,0xbac2c5]
      const bottom=Math.max(ground-4,low)
      const high=ground+h
      const rot=-azimuth*.001
      if(high>bottom+.18){
        b.block(id,x,(high+bottom)*.5,y,w,high-bottom,l,tint(colors[ink%colors.length],.72+(ink%250)*.001),rot)
        // 고층 원경 스카이라인 셋백 크라운 및 항공장애등
        if(h>=52&&w>10&&l>10){
          const crownH=Math.min(12,h*.14)
          b.block(id,x,high+crownH*.5,y,w*.68,crownH,l*.68,tint(colors[(ink+1)%colors.length],.85),rot)
          if(night)b.block('red',x,high+crownH+.7,y,1.4,1.2,1.4,0xff2820,rot)
        }
      }
    }
    this.scene.add(b.finish().group)
    this.horizon.group.traverse(o=>{o.castShadow=false;o.receiveShadow=false})
  }
  update(d:number,mode:LightMode,snow=false){
    this.snowUniform.value=snow?1:0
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
      const lmKey=mode+(snow?'_snow':'')
      if(this.landmarkMode!==lmKey){
        this.landmarks?.dispose()
        this.landmarks=buildSeoulLandmarks(this.c,this.kit,mode,snow)
        this.scene.add(this.landmarks.group)
        this.landmarkMode=lmKey
      }
    }
    this.corridor?.update(p.x,p.z,mode,surfaceVisible,snow)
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
          const hasPodium=h>=22&&w>=11&&l>=11&&bottom<=datum+1
          const bodyBottom=hasPodium?bottom+4.2:bottom
          if(hasPodium&&top>bodyBottom+4){
            b.block('base',x,bottom+2.1,y,w+.6,4.2,l+.6,0x3c434a,rot)
            b.block('base',x,bottom+4.3,y,w+.8,.28,l+.8,0x7d848a,rot)
          }
          const facadeId=facade(this.kit,type,mode)
          if(top>bodyBottom+.2){
            b.block(facadeId,x,(top+bodyBottom)*.5,y,w,top-bodyBottom,l,paint,rot)
          }
          // 옥상 파라펫 테두리 및 고층 셋백/옥탑/항공장애등 디테일
          b.block('base',x,top+.22,y,w+.38,.44,l+.38,0x7a7f84,rot)
          const nightMode=mode==='night'||mode==='dusk'
          if(h>=34&&w>11&&l>11){
            const setH=Math.min(7.5,h*.14)
            b.block(facadeId,x,top+.44+setH*.5,y,w*.72,setH,l*.72,tint(paint,1.06),rot)
            b.block('base',x,top+.44+setH+.18,y,w*.75,.36,l*.75,0x6e757c,rot)
            if(nightMode&&h>=44){
              b.block('strip',x,top+.44+setH+.05,y,w*.74,.22,l*.74,0xffe8c2,rot)
              b.block('red',x,top+.44+setH+.85,y,.9,.8,.9,0xff2820,rot)
            }
          }else if(h>=15&&w>6&&l>6){
            const pw=Math.min(5.8,w*.36),pl=Math.min(5.8,l*.42),ph=1.8+(rng()*2.0)
            b.block('base',x,top+.44+ph*.5,y,pw,ph,pl,0x8f9499,rot)
            b.block('base',x,top+.44+ph+.12,y,pw+.3,.22,pl+.3,0x6b7178,rot)
            if(w>10&&l>10){
              b.block('steel',x+pw*.32,top+.44+.55,y-pl*.3,Math.min(2.4,w*.18),1.1,Math.min(2.4,l*.18),0x646a70,rot)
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
