import * as T from 'three'
import {HDRLoader} from 'three/addons/loaders/HDRLoader.js'
import {random} from './geometry.ts'
import type {Preferences} from '../ui.ts'
export const font='"Inter Variable","Malgun Gothic","Apple SD Gothic Neo",sans-serif'
export const latin='"Inter Variable",Arial,sans-serif'
export function canvasMap(w:number,h:number,draw:(ctx:CanvasRenderingContext2D,w:number,h:number)=>void){
  const canvas=document.createElement('canvas')
  canvas.width=w;canvas.height=h
  const ctx=canvas.getContext('2d')!
  draw(ctx,w,h)
  const tex=new T.CanvasTexture(canvas)
  tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=8
  return tex
}
const names={cement:'concrete_wall_009',liner:'concrete_slab_wall_02',bed:'concrete_floor_03',stone:'gravel_floor',granite:'granite_tile_03',tile:'long_white_tiles',porcelain:'interior_tiles',grime:'metal_plate_02'}
const dim={cement:1.82,liner:2.1,bed:2.5,stone:1.7,granite:1.8,tile:1.27,porcelain:1.9,grime:2}
export type LightMode='day'|'dusk'|'night'
export function lightingMode(choice:Preferences['light']):LightMode{
  if(choice==='day')return 'day'
  if(choice==='sunrise'||choice==='golden'||choice==='dusk')return 'dusk'
  if(choice==='twilight'||choice==='night')return 'night'
  const date=new Date(Date.now()+32400000)
  const hour=date.getUTCHours()+date.getUTCMinutes()/60
  const k=Math.cos((date.getUTCMonth()-.12)*Math.PI/6)
  const dawn=5.4+1.15*k,dusk=17.6-1.11*k
  return hour<dawn-.55||hour>dusk+.58?'night':hour<dawn+.52||hour>dusk-.64?'dusk':'day'
}
type Mat=T.MeshStandardMaterial|T.MeshBasicMaterial
export class Surfaces{
  readonly tile=dim
  private textures=new Set<T.Texture>()
  private items=new Map<string,Mat>()
  private copies=new Map<string,Mat>()
  private signUsers=new Map<string,number>()
  private progress=0
  stationEnv!:T.DataTexture
  facades!:T.Texture
  private facadesPromise?:Promise<void>
  private released=false
  readonly weatherUniforms={uSnow:{value:0},uWet:{value:0},uOutside:{value:1}}
  setWeather(snow:number,wet:number,outside:number){
    this.weatherUniforms.uSnow.value=snow
    this.weatherUniforms.uWet.value=wet
    this.weatherUniforms.uOutside.value=outside
  }
  constructor(){
    this.set('base',new T.MeshStandardMaterial({roughness:.64,metalness:.08}))
    this.set('rubber',new T.MeshStandardMaterial({roughness:.91}))
    this.set('paint',new T.MeshStandardMaterial({roughness:.26,metalness:.19}))
    this.set('steel',new T.MeshStandardMaterial({roughness:.33,metalness:.76}))
    this.set('chrome',new T.MeshStandardMaterial({roughness:.16,metalness:.91}))
    this.set('glass',new T.MeshStandardMaterial({color:0xbddeea,roughness:.12,metalness:.4,transparent:true,opacity:.185,depthWrite:false}))
    this.set('light',new T.MeshBasicMaterial())
    this.set('dim',new T.MeshBasicMaterial({color:new T.Color(.48,.48,.48)}))
    this.set('gloom',new T.MeshBasicMaterial({color:0x020509}))
    this.set('red',new T.MeshBasicMaterial({color:new T.Color(2.8,.065,.02)}))
    this.set('lamp',new T.MeshBasicMaterial({color:new T.Color(3.6,3.56,3.39)}))
    this.set('strip',new T.MeshBasicMaterial({color:new T.Color(1.44,1.5,1.54)}))
    this.set('shadow',new T.MeshBasicMaterial({transparent:true,opacity:.72,depthWrite:false,color:0x050708,map:this.keep(canvasMap(128,128,(ctx,w,h)=>{
      const gr=ctx.createRadialGradient(w/2,h/2,0,w/2,h/2,w/2)
      gr.addColorStop(0,'#fff');gr.addColorStop(.44,'#ffffffdc');gr.addColorStop(.8,'#ffffff27');gr.addColorStop(1,'#ffffff00')
      ctx.fillStyle=gr;ctx.fillRect(0,0,w,h)
    }))}))
    this.set('reflection',new T.MeshBasicMaterial({transparent:true,opacity:.1,depthWrite:false,blending:T.AdditiveBlending,map:this.keep(canvasMap(128,128,(ctx,w,h)=>{
      const gr=ctx.createLinearGradient(0,0,w,0)
      gr.addColorStop(0,'#ffffff00');gr.addColorStop(.48,'#ffffffae');gr.addColorStop(.52,'#ffffffae');gr.addColorStop(1,'#ffffff00')
      ctx.fillStyle=gr;ctx.fillRect(0,0,w,h)
    }))}))
    this.tactile()
  }
  keep<M extends T.Texture>(tex:M):M{if(this.released)tex.dispose();else this.textures.add(tex);return tex}
  set(key:string,m:Mat){
    m.side=T.DoubleSide;m.forceSinglePass=true;m.name=key
    if(this.released)m.dispose()
    else this.items.set(key,m)
    return key
  }
  has(key:string){return this.items.has(key)}
  sign(key:string,texture:T.Texture,brightness=.92){
    this.keep(texture)
    return this.set(key,new T.MeshBasicMaterial({map:texture,color:new T.Color(brightness,brightness,brightness)}))
  }
  // The same 100 m mark can occur in two different 60 m track batches.
  // Release its map as soon as the final visible owner is gone.
  ownSign(key:string){
    this.signUsers.set(key,(this.signUsers.get(key)??0)+1)
  }
  dropSign(key:string){
    const users=this.signUsers.get(key)??0
    if(users>1)this.signUsers.set(key,users-1)
    else if(users){
      this.signUsers.delete(key)
      this.remove([key])
    }
  }
  remove(keys:string[]){
    for(const key of keys){
      const m=this.items.get(key)
      if(!m)continue
      if(m.map){m.map.dispose();this.textures.delete(m.map)}
      m.dispose();this.items.delete(key)
    }
  }
  material(key:string,vertex=false):Mat{
    const mat=this.items.get(key)
    if(!mat)throw Error('Unknown material '+key)
    if(!vertex)return mat
    if(!this.copies.has(key)){
      const m=mat.clone()
      m.vertexColors=true;this.copies.set(key,m)
    }
    return this.copies.get(key)!
  }
  private tactile(){
    for(const bump of [true,false]){
      const texture=canvasMap(256,256,(c,w,h)=>{
        c.fillStyle='#f0ad26';c.fillRect(0,0,w,h)
        const rng=random(4771)
        for(let n=0;n<7000;n++){
          c.fillStyle=rng()>.5?'#fff2':'#2222';c.fillRect(rng()*w,rng()*h,1.5,1.5)
        }
        c.strokeStyle='#a67316';c.lineWidth=3;c.strokeRect(0,0,w,h)
        for(let i=0;i<(bump?5:4);i++)for(let j=0;j<(bump?5:1);j++){
          const x=w/(bump?5:4)*(i+.5),y=bump?h/5*(j+.5):h/2
          c.beginPath()
          if(bump)c.arc(x,y,12,0,Math.PI*2)
          else c.roundRect(x-10,9,20,h-18,6)
          c.shadowColor='#693d02';c.shadowBlur=3;c.shadowOffsetY=4
          c.fillStyle='#ffcb41';c.fill()
          c.shadowOffsetY=0;c.shadowBlur=0;c.strokeStyle='#ffc33e';c.lineWidth=1;c.stroke()
        }
      })
      texture.wrapS=texture.wrapT=T.RepeatWrapping
      this.keep(texture)
      this.set(bump?'bumps':'ribs',new T.MeshStandardMaterial({map:texture,bumpMap:texture,bumpScale:.04,roughness:.49}))
    }
  }
  async loadFacades(){
    if(this.facades)return
    return this.facadesPromise??=new T.TextureLoader().loadAsync('/art/facades.webp').then(tex=>{
      tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=8;this.facades=this.keep(tex)
    }).catch(err=>{this.facadesPromise=undefined;throw err})
  }
  async load(progress:(value:number)=>void,ginza=false){
    const loader=new T.TextureLoader()
    const hdr=new HDRLoader()
    const step=()=>progress(++this.progress/(ginza?27:26))
    const environment=async(key:'stationEnv',name:string)=>{
      const map=this.keep(await hdr.loadAsync('/materials/'+name+'.hdr'))
      map.mapping=T.EquirectangularReflectionMapping
      this[key]=map;step()
    }
    const print=async()=>{
      const posters:[string,string,string,string,string][]=[
        ['#0a4f38','#00A84D','서울 2호선 순환선','시청 · 을지로 · 성수 · 잠실 · 강남 · 홍대입구','LINE 2'],
        ['#8e1b1b','#c0392b','비상시 행동요령','비상통화장치 및 출입문 수동개방 레버 위치 확인','SAFETY'],
        ['#14375a','#2980b9','한강과 만나는 서울','잠실철교 · 당산철교 · 한강공원 나들이','SEOUL'],
        ['#2c3e50','#16a085','안전선 뒤에서 승차','열차가 완전히 정차한 후 차례대로 승하차하세요','ETIQUETTE']
      ]
      for(let n=0;n<4;n++){
        const [bg,accent,title,sub,tag]=posters[n]
        const t=this.keep(canvasMap(1024,1024,(p,w,h)=>{
          const g=p.createLinearGradient(0,0,0,h)
          g.addColorStop(0,bg);g.addColorStop(1,accent)
          p.fillStyle=g;p.fillRect(0,0,w,h)
          p.fillStyle='#ffffff22';p.fillRect(0,0,w,90)
          p.fillStyle='#00000044';p.beginPath();p.roundRect(70,150,240,56,10);p.fill()
          p.fillStyle='#fff';p.textAlign='center';p.textBaseline='middle'
          p.font='700 28px '+latin;p.fillText(tag,190,178,210)
          p.font='800 84px '+font;p.fillText(title,w/2,440,w-120)
          p.fillStyle='#eef5fa';p.font='500 38px '+font;p.fillText(sub,w/2,570,w-140)
          p.fillStyle='#ffffff66';p.fillRect(100,820,w-200,6)
          p.fillStyle='#ffffffdd';p.font='700 30px '+font;p.fillText('SEOUL LINE 2  ·  FAN SIM',w/2,890,w-160)
        }))
        this.set('ad'+n,new T.MeshBasicMaterial({map:t,color:new T.Color(.86,.86,.86)}))
      }
      step()
    }
    await Promise.all([
      ginza?loader.loadAsync('/art/boulevard.png').then(tex=>{
        tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=8
        this.sign('street-print',tex,.57)
        for(const amber of [false,true]){
          const insert=canvasMap(192,768,(p,w,h)=>{
            const rng=random(amber?326:1811)
            const glow=p.createLinearGradient(0,0,0,h)
            for(const [pos,value] of (amber?
              [[0,'#fff2cd'],[.09,'#f9d28d'],[.42,'#baa16a'],[.82,'#bba376'],[.96,'#ffda97'],[1,'#fff9eb']]:
              [[0,'#f6f99b'],[.15,'#9aad72'],[.44,'#384f53'],[.58,'#2e434e'],[.94,'#b5bb69'],[1,'#f9f8a9']]) as [number,string][])glow.addColorStop(pos,value)
            p.fillStyle=glow;p.fillRect(0,0,w,h)
            for(let n=0;n<1500;n++){
              p.fillStyle=rng()>.45?'#1a0a0007':'#ffffff0c'
              p.fillRect(rng()*w,0,1,h*(.6+.4*rng()))
            }
            for(let n=0;n<4500;n++){
              p.fillStyle=rng()>.5?'#3c1d0625':'#ffffff1a';p.fillRect(rng()*w,rng()*h,1+rng()*3,1+rng()*3)
            }
          })
          this.sign(amber?'ochre-post':'jade-post',insert,amber?.83:.65)
        }
        step()
      }):undefined,
      environment('stationEnv','dresden_station_night'),print(),
      ...Object.entries(names).map(async([key,name])=>{
        const [map,normalMap,roughnessMap]=await Promise.all(['Diffuse','nor_gl','Rough'].map(async type=>{
          const tex=this.keep(await loader.loadAsync('/materials/'+name+'_'+type+'.webp'))
          tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.anisotropy=type==='Diffuse'?8:4
          if(type==='Diffuse')tex.colorSpace=T.SRGBColorSpace
          step();return tex
        }))
        const glossy=['granite','tile','porcelain'].includes(key)
        const mat=new T.MeshStandardMaterial({
          map,normalMap,roughnessMap,normalScale:new T.Vector2().setScalar(glossy?.48:key==='stone'?1.25:.88),
          roughness:key==='granite'?.47:glossy?.55:.94,metalness:key==='grime'?.56:glossy?.1:0
        })
        if(key==='stone'||key==='cement'||key==='bed'){
          const snowGain=key==='stone'?.92:key==='bed'?.78:.72
          mat.customProgramCacheKey=()=>`weather-surface-${key}-v1`
          mat.onBeforeCompile=shader=>{
            shader.uniforms.uSnow=this.weatherUniforms.uSnow
            shader.uniforms.uWet=this.weatherUniforms.uWet
            shader.uniforms.uOutside=this.weatherUniforms.uOutside
            shader.vertexShader='varying vec3 vWPos;varying vec3 vWNorm;\n'+shader.vertexShader
              .replace('#include <worldpos_vertex>',`
                #include <worldpos_vertex>
                vec4 wp=vec4(transformed,1.);
                mat3 wnMat=mat3(modelMatrix);
                #ifdef USE_INSTANCING
                  wp=instanceMatrix*wp;
                  wnMat=mat3(modelMatrix)*mat3(instanceMatrix);
                #endif
                vWPos=(modelMatrix*wp).xyz;
                vWNorm=normalize(wnMat*objectNormal);
              `)
            shader.fragmentShader=`varying vec3 vWPos;varying vec3 vWNorm;uniform float uSnow;uniform float uWet;uniform float uOutside;
              float wxHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
              float wxNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(wxHash(i),wxHash(i+vec2(1,0)),f.x),mix(wxHash(i+vec2(0,1)),wxHash(i+vec2(1,1)),f.x),f.y);}
            \n`+shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
              #include <roughnessmap_fragment>
              float upFace=smoothstep(.35,.88,vWNorm.y)*uOutside;
              if(uSnow>.005&&upFace>.005){
                float sn=wxNoise(vWPos.xz*.22)*.6+wxNoise(vWPos.xz*1.1)*.4;
                float sMask=clamp(upFace*uSnow*${snowGain.toFixed(2)}*smoothstep(.22,.78,sn+.22),0.,1.);
                diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.92,.95,.99),sMask);
                roughnessFactor=mix(roughnessFactor,.93,sMask);
              }
              if(uWet>.005&&upFace>.005){
                float wn=wxNoise(vWPos.xz*.16)*.65+wxNoise(vWPos.xz*.75)*.35;
                float puddle=smoothstep(.34,.72,wn)*upFace*uWet;
                diffuseColor.rgb*=1.-puddle*.24;
                roughnessFactor=mix(roughnessFactor,.14,puddle);
              }
            `)
          }
        }
        this.set(key,mat)
      })
    ])
    // The faces of instanced moulded parts are far smaller than one metre.
    // Sample in local object metres to avoid stretching a full concrete slab
    // over one clamp, sleeper or steel post.
    const patina=(this.material('bed') as T.MeshStandardMaterial).map!
    const railParts:Record<string,number>={base:.25,steel:.115,rubber:.17,paint:.085,chrome:.051,sleeper:.49,column:.38}
    this.set('sleeper',new T.MeshStandardMaterial({roughness:.91}))
    this.set('column',new T.MeshStandardMaterial({roughness:.83}))
    for(const [key,amount] of Object.entries(railParts)){
      const m=this.material(key)
      const snowGain=key==='sleeper'?.82:key==='base'?.74:key==='paint'?.35:key==='column'?.45:0
      const wetGain=key==='chrome'?0:.75
      m.customProgramCacheKey=()=>`built-surface-v2-${key}`
      m.onBeforeCompile=shader=>{
        shader.uniforms.patina={value:patina}
        shader.uniforms.amount={value:amount}
        shader.uniforms.uSnow=this.weatherUniforms.uSnow
        shader.uniforms.uWet=this.weatherUniforms.uWet
        shader.uniforms.uOutside=this.weatherUniforms.uOutside
        shader.vertexShader='varying vec3 vMould;varying vec3 vScale;varying vec3 vWPos;varying vec3 vWNorm;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
          #include <begin_vertex>
          vScale=vec3(1.);
          mat3 wRot=mat3(modelMatrix);
          #ifdef USE_INSTANCING
            vScale=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
            wRot=mat3(modelMatrix)*mat3(instanceMatrix);
            vWPos=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz;
          #else
            vWPos=(modelMatrix*vec4(position,1.)).xyz;
          #endif
          vWNorm=normalize(wRot*objectNormal);
          vMould=position;
        `)
        shader.fragmentShader=`varying vec3 vMould;varying vec3 vScale;varying vec3 vWPos;varying vec3 vWNorm;uniform sampler2D patina;uniform float amount;uniform float uSnow;uniform float uWet;uniform float uOutside;
          float wxHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
          float wxNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(wxHash(i),wxHash(i+vec2(1,0)),f.x),mix(wxHash(i+vec2(0,1)),wxHash(i+vec2(1,1)),f.x),f.y);}
        \n`+shader.fragmentShader
          .replace('#include <roughnessmap_fragment>',`
            #include <roughnessmap_fragment>
            vec3 obj=vMould*vScale;
            vec2 patchCoord=obj.xz+obj.y*vec2(.57,.85);
            vec3 dustMap=texture2D(patina,patchCoord*.46).rgb;
            float grain=texture2D(patina,patchCoord*3.3).g;
            vec3 dust=clamp(dustMap*2.76+grain*1.29,vec3(.08),vec3(2.0));
            vec3 dis=min((.5-abs(vMould))*vScale,vec3(1.));
            float bevel=min(max(dis.x,dis.y),min(max(dis.y,dis.z),max(dis.x,dis.z)));
            float corner=1.-smoothstep(.0,.0029,bevel);
            float floorAO=1.-smoothstep(.0,.12,abs((.5+vMould.y)*vScale.y));
            diffuseColor.rgb*=mix(vec3(1.),dust,amount)*(1.-floorAO*amount*.52);
            diffuseColor.rgb+=vec3(corner*.019);
            roughnessFactor=clamp(roughnessFactor+(grain-.2)*amount,.05,1.);
            float upFace=smoothstep(.42,.9,vWNorm.y)*uOutside;
            if(${snowGain.toFixed(2)}>.001&&uSnow>.005&&upFace>.005){
              float sn=wxNoise(vWPos.xz*.28)*.6+wxNoise(vWPos.xz*1.3)*.4;
              float sMask=clamp(upFace*uSnow*${snowGain.toFixed(2)}*smoothstep(.26,.82,sn+.2),0.,1.);
              diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.92,.95,.99),sMask);
              roughnessFactor=mix(roughnessFactor,.92,sMask);
            }
            if(${wetGain.toFixed(2)}>.001&&uWet>.005&&upFace>.005){
              float wn=wxNoise(vWPos.xz*.18)*.65+wxNoise(vWPos.xz*.85)*.35;
              float puddle=smoothstep(.38,.74,wn)*upFace*uWet*${wetGain.toFixed(2)};
              diffuseColor.rgb*=1.-puddle*.22;
              roughnessFactor=mix(roughnessFactor,.16,puddle);
            }
          `)
      }
    }
  }
  dispose(){
    this.released=true
    for(const m of [...this.items.values(),...this.copies.values()])m.dispose()
    for(const t of this.textures)t.dispose()
    this.items.clear();this.copies.clear();this.textures.clear();this.signUsers.clear()
  }
}
