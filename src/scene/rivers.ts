import * as T from 'three'
import {type Course} from '../course.ts'
import {Batch,PI} from './geometry.ts'
import {gapAt} from './way.ts'
import {Riverside,arakawa,riverData} from './riverside.ts'
import type {LightMode,Surfaces} from './materials.ts'
import type {EnvParams} from './timeofday.ts'

import {spans} from './bridges.ts'

/** 한강 철교(잠실철교·당산철교) 트러스 및 교각/쇄빙선/거더 구조물 생성. */
function structure(c:Course,kit:Surfaces,start:number,end:number,truss:boolean){
  const b=new Batch(c,kit,'Han River crossing')
  const abutment=(at:number,dir:number,x:number)=>{
    // 철교 양단 콘크리트 교대 및 날개벽
    const h=Math.max(4,c.frame(at).y+1.2)
    const minX=Math.min(0,x),maxX=Math.max(0,x),span=Math.abs(x)
    b.box('base',at+dir*1.4,x*.5,-h*.5-0.2,span+7.6,h,3.2,0x7d7a74)
    b.box('base',at+dir*1.4,x*.5,-0.12,span+8.1,0.42,3.5,0x94918a)
    for(const s of [-1,1]){
      const wingX=s<0?minX-3.8:maxX+3.8
      b.box('base',at+dir*3.2,wingX+s*1.2,-h*.35,2.4,h*.7,3.8,0x73706a,s*dir*0.28)
    }
  }
  if(truss){
    const count=Math.max(80,Math.round((end-start)/9))
    const pitch=(end-start)/count
    const main=0x8fa3ad,trim=0x4f5d66,girder=0x3c4852
    const h=7.74,side=2.89
    const midX=gapAt(c,(start+end)/2)
    abutment(start,-1,midX)
    abutment(end,1,midX)
    for(let i=0;i<count;i++){
      const a=start+i*pitch,z=a+pitch,x=gapAt(c,a)
      const minX=Math.min(0,x),maxX=Math.max(0,x),span=Math.abs(x)
      const y0=i%2===0?.03:h,y1=i%2===0?h:.03
      for(const s of [-1,1]){
        const edge=s<0?minX-side:maxX+side
        const from=b.coord(a,edge,y0),to=b.coord(z,edge,y1)
        b.rod('paint',from,to,.181,main,.352)
        for(const k of [-1,1]){
          const col=edge+k*.205
          b.rod('paint',b.coord(a,col,y0),b.coord(z,col,y1),.203,trim,.069)
        }
        b.rod('paint',b.coord(a,edge,h),b.coord(z,edge,h),.247,main,.57)
        b.rod('paint',b.coord(a,edge,.37),b.coord(z,edge,.37),.376,main,.38)
        b.box('paint',a,edge,y0,.61,.87,1.24,trim)
        b.box('paint',a,edge-.01*s,y0,.617,.63,1.37,main)
        // 볼트 체결 판재 및 리벳 디테일
        b.box('steel',a,edge-.325*s,y0,.045,.57,1.2,0x8e9da4)
        for(const dy of [-.16,.16])for(let q=-2;q<=2;q++)
          b.box('paint',a+.218*q,edge-.361*s,y0+dy,.042,.063,.069,0xc7d1d9)
        b.rod('steel',b.coord(a,edge-.254*s,h-.205),b.coord(z,edge-.254*s,h-.205),.039,0x667483,.096)
        // 하부 판형 거더(Plate Girder) 및 보강재
        b.box('paint',a+pitch*.5,edge,-0.82,.26,1.18,pitch,girder)
        b.box('paint',a+pitch*.5,edge,-0.22,.48,.12,pitch,trim)
        b.box('paint',a+pitch*.5,edge,-1.38,.48,.12,pitch,trim)
        b.box('steel',a,edge,-0.82,.42,1.12,.09,0x55626b)
        // 유지보수 점검 통로 및 안전 난간
        const walk=edge-s*0.56
        b.box('steel',a+pitch*.5,walk,-0.16,.62,.06,pitch,0x495055)
        b.rod('steel',b.coord(a,walk-s*.25,0.88),b.coord(z,walk-s*.25,0.88),.032,0x6f7b82)
        if(i%2===0)b.box('steel',a,walk-s*.25,0.36,.05,1.04,.05,0x636e75)
        if(i%8===0){
          b.box('paint',a,edge,h*.5,.42,h,.46,main)
          b.box('base',a,edge,.65,.54,.43,.64,trim)
        }
        if(i%2===1)b.rod('steel',b.coord(a,edge,h),b.coord(z,s<0?maxX+side:minX-side,h),.089,0x70868a,.14)
      }
      b.rod('paint',b.coord(a,minX-side,h),b.coord(a,maxX+side,h),.18,main,.27)
      b.rod('steel',b.coord(a,minX-side,h-.2),b.coord(a,maxX+side,h-.2),.064,trim,.32)
      // 교각 + 코핑 + 유선형 쇄빙선(Cutwater) + 교좌장치
      if(i>0 && i%10===0){
        b.box('base',a,x*.5,-1.65,span+6.9,0.52,1.9,0x85847e)
        b.box('steel',a,minX-side,-1.48,0.7,0.22,0.7,0x272a2e)
        b.box('steel',a,maxX+side,-1.48,0.7,0.22,0.7,0x272a2e)
        const above=Math.max(4.5,c.frame(a).y+2.5)
        b.box('base',a,x*.5,-1.9-above*.5,span+4.2,above,2.25,0x9e9a91)
        // 상·하류 쇄빙선 돌출부
        for(const s of [-1,1]){
          const nose=s<0?minX-2.2-span*.15:maxX+2.2+span*.15
          b.box('base',a,nose,-1.9-above*.5,2.6,above*0.82,1.45,0x8d8980,Math.PI/4)
        }
      }
      if(i%3===0){
        b.rod('steel',b.coord(a,0,4.71),b.coord(a,0,h),.046,0x555a58)
        b.rod('steel',b.coord(a,x,4.71),b.coord(a,x,h),.046,0x555a58)
      }
    }
  }else{
    // 실제 서울 2호선 잠실철교·당산철교: 오픈형 한강 철교 + 병행 차도(좌) + 적갈색 자전거·보행자 데크(우) + 가로등/볼라드 조명
    const pitch=12
    const count=Math.max(40,Math.round((end-start)/pitch))
    const step=(end-start)/count
    const girder=0x525c64,railColor=0xd4d7db,postColor=0xadb4ba
    const deckY=-0.26
    for(let i=0;i<count;i++){
      const a=start+i*step,x=gapAt(c,a)
      const minX=Math.min(0,x),maxX=Math.max(0,x),span=Math.abs(x)
      for(const s of [-1,1]){
        const edge=s<0?minX-2.82:maxX+2.82
        // 하부 강철 판형 거더
        b.box('paint',a+step*.5,edge,-0.88,.32,1.12,step,girder)
        b.box('steel',a+step*.5,edge,-0.28,.48,.10,step,0x6e7880)
        // 상단 연회색 난간 레일 및 조밀한 수직 살대 (실제 잠실철교·당산철교 난간 스타일)
        b.box('paint',a+step*.5,edge,1.22,.10,.08,step,railColor)
        b.box('paint',a+step*.5,edge,0.72,.08,.06,step,postColor)
        for(let sub=0;sub<step;sub+=1.2){
          b.box('steel',a+sub,edge,0.68,.045,1.08,.045,postColor)
        }
      }
      // 좌측 병행 도로교 데크 (아스팔트 차도 + 콘크리트 방호벽 + 차선 + 외측 가드레일)
      const roadEdge=minX-2.98
      const roadW=6.8
      const roadMid=roadEdge-roadW*.5
      b.box('cement',a+step*.5,roadEdge-0.18,0.22,0.42,0.92,step,0xc2c5c8)
      b.box('base',a+step*.5,roadMid,deckY,roadW,0.28,step,0x3a3f46)
      b.box('paint',a+step*.5,roadMid,deckY+0.15,0.16,0.02,step,0xd9b34a)
      b.box('paint',a+step*.5,roadEdge-roadW+0.25,0.26,0.34,0.88,step,0xbec2c6)
      b.box('steel',a+step*.5,roadEdge-roadW+0.12,0.98,0.09,0.08,step,railColor)
      for(let sub=0;sub<step;sub+=2.4){
        b.box('steel',a+sub,roadEdge-roadW+0.12,0.64,0.05,0.72,0.05,postColor)
      }
      // 우측 보행자·자전거 데크 (콘크리트 보도 + 적갈색 자전거도로 + 난간 + 볼라드 조명)
      const walkEdge=maxX+2.98
      const walkW=4.2
      b.box('cement',a+step*.5,walkEdge+0.68,deckY+0.04,1.36,0.30,step,0xc9ccd0)
      b.box('base',a+step*.5,walkEdge+2.42,deckY+0.04,2.15,0.30,step,0x945247)
      b.box('cement',a+step*.5,walkEdge+3.82,deckY+0.04,0.68,0.30,step,0xc2c5c9)
      // 우측 외곽 난간
      const outerR=walkEdge+walkW
      b.box('paint',a+step*.5,outerR,1.18,0.10,0.08,step,railColor)
      b.box('paint',a+step*.5,outerR,0.68,0.08,0.06,step,postColor)
      for(let sub=0;sub<step;sub+=1.2){
        b.box('steel',a+sub,outerR,0.62,0.045,1.08,0.045,postColor)
      }
      // 보도/방호벽 LED 볼라드 조명 (12m 간격)
      b.box('base',a+step*.5,walkEdge+0.22,0.08,0.22,0.44,0.22,0x495058)
      b.box('lamp',a+step*.5,walkEdge+0.14,0.16,0.08,0.14,0.14,0xffe4a8)
      b.box('lamp',a+step*.5,roadEdge-0.18,0.52,0.10,0.10,0.18,0xffdf99)
      // 36m 간격 교량 가로등 (우측 보도 + 좌측 차도 외곽)
      if(i%3===1){
        const poleX=walkEdge+3.55
        b.box('steel',a,poleX,3.6,0.14,7.4,0.14,0x4f575e)
        b.box('steel',a,poleX-0.55,7.15,1.25,0.09,0.11,0x586068)
        b.box('lamp',a,poleX-1.08,7.06,0.48,0.09,0.22,0xfff0cc)
        const poleL=roadEdge-roadW+0.35
        b.box('steel',a,poleL,3.5,0.14,7.2,0.14,0x4f575e)
        b.box('steel',a,poleL+0.55,6.95,1.2,0.09,0.11,0x586068)
        b.box('lamp',a,poleL+1.05,6.86,0.46,0.09,0.22,0xfff0cc)
      }
      // 36m 간격 콘크리트 교각 + 코핑 + 쇄빙선
      if(i>0 && i%3===0){
        b.box('base',a,x*.5,-1.65,span+17.2,0.56,2.1,0x85847e)
        const above=Math.max(4.5,c.frame(a).y+2.5)
        b.box('base',a,x*.5,-1.9-above*.5,span+11.5,above,2.45,0x9e9a91)
        for(const s of [-1,1]){
          const nose=s<0?minX-5.8-span*.15:maxX+5.8+span*.15
          b.box('base',a,nose,-1.9-above*.5,2.8,above*0.82,1.55,0x8d8980,Math.PI/4)
        }
      }
    }
  }
  return b.finish()
}
const waterVertex=`
varying vec3 vPos;
varying vec4 vReflCoord;
uniform mat4 uReflMatrix;
void main(){
  vec4 p=modelMatrix*vec4(position,1.);
  vPos=p.xyz;
  vReflCoord=uReflMatrix*p;
  gl_Position=projectionMatrix*viewMatrix*p;
}`
const waterPixel=`
varying vec3 vPos;
varying vec4 vReflCoord;
uniform float phase;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uZenith;
uniform vec3 uHorizonSun;
uniform vec3 uHorizonAway;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform float uGlow;
uniform float uLamps;
uniform float uLightning;
uniform float uWet;
uniform float uSnow;
uniform float uHasRefl;
uniform sampler2D uReflMap;

float randomWave(vec2 p){
  vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float wavesAt(vec2 p){
  vec2 i=floor(p);
  vec2 f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(randomWave(i),randomWave(i+vec2(1,0)),f.x),
    mix(randomWave(i+vec2(0,1)),randomWave(i+vec2(1,1)),f.x),f.y);
}
float waveHeight(vec2 p, float footprint, float gust){
  float swell=wavesAt(p*vec2(.042,.22)+vec2(-phase*.10,phase*.32));
  float a=wavesAt(p*vec2(.24,1.75)+vec2(phase*.29,-phase*.68));
  float b=wavesAt(p*vec2(1.05,5.2)+vec2(-phase*.26,phase*1.32));
  float cap=wavesAt(p*vec2(2.8,9.6)+vec2(phase*.55,phase*2.1));
  float h=(swell-.5)*.40*(1.-smoothstep(2.5,18.,footprint));
  h+=(a-.5)*.44*gust*(1.-smoothstep(.35,2.5,footprint));
  h+=(b-.5)*(.20+.16*uWet)*gust*(1.-smoothstep(.08,.6,footprint));
  h+=(cap-.5)*(.06+.14*uWet)*(1.-smoothstep(.03,.28,footprint));
  return h;
}
void main(){
  vec3 toEye=cameraPosition-vPos;
  float r=length(toEye);
  vec3 eye=toEye/max(r,1e-4);
  vec2 p=mat2(.73,-.68,.68,.73)*vPos.xz;
  float footprint=length(fwidth(p));
  // Wind gust patchiness: calm mirror streaks mixed with rippled patches
  float patchN=wavesAt(p*vec2(0.011,0.024)+vec2(phase*0.015,-phase*0.025));
  float gust=mix(0.42,1.25,smoothstep(0.24,0.78,patchN));
  float eps=0.35;
  float h0=waveHeight(p,footprint,gust);
  float hx=waveHeight(p+vec2(eps,0.0),footprint,gust);
  float hz=waveHeight(p+vec2(0.0,eps),footprint,gust);
  float distFade=1.-smoothstep(90.,950.,r);
  float slopeScale=(1.95+0.55*uWet)*distFade;
  vec3 nLocal=normalize(vec3((h0-hx)*slopeScale,1.0,(h0-hz)*slopeScale));
  vec3 N=normalize(vec3(nLocal.x*.73+nLocal.z*.68,nLocal.y,-nLocal.x*.68+nLocal.z*.73));

  // Schlick Fresnel reflection of live sky dome colors (restrained cap so overcast skies don't wash out river tone)
  float ndv=max(dot(N,eye),0.0);
  float fresnel=0.05+0.77*pow(1.0-ndv,3.6);
  vec3 refl=reflect(-eye,N);
  refl.y=max(refl.y,0.0);
  vec2 sunFlat=normalize(uSunDir.xz+vec2(1e-5,0.0));
  vec2 reflFlat=normalize(refl.xz+vec2(1e-5,0.0));
  float toward=pow(max(dot(reflFlat,sunFlat)*0.5+0.5,0.0),2.6);
  vec3 horizon=mix(uHorizonAway,uHorizonSun,toward);
  vec3 skyRefl=mix(horizon,uZenith,smoothstep(0.0,0.48,refl.y));

  // Real-time planar reflection of skyline, Lotte World Tower & bridges
  if(uHasRefl>0.5 && vReflCoord.w>0.1){
    vec2 rUv=(vReflCoord.xy/vReflCoord.w)*0.5+0.5;
    float edgeMask=smoothstep(0.0,0.06,rUv.x)*smoothstep(1.0,0.94,rUv.x)*smoothstep(0.0,0.06,rUv.y)*smoothstep(1.0,0.94,rUv.y);
    float bankDamp=smoothstep(0.015,0.22,eye.y);
    vec2 distUv=N.xz*vec2(0.042,0.085)*(0.22+0.78*distFade)*bankDamp;
    vec2 uv0=clamp(rUv+distUv,0.004,0.996);
    vec2 blurStep=vec2(0.0028,0.0065)*(0.5+0.5*gust+0.4*uWet);
    vec3 planar=texture2D(uReflMap,uv0).rgb*0.5
      +texture2D(uReflMap,clamp(uv0+vec2(blurStep.x,blurStep.y),0.004,0.996)).rgb*0.25
      +texture2D(uReflMap,clamp(uv0-vec2(blurStep.x,blurStep.y),0.004,0.996)).rgb*0.25;
    skyRefl=mix(skyRefl,planar,edgeMask*0.86);
  }

  // Deep Han River water body tinted slightly by ambient sky (preserves slate-teal depth even in overcast/storm)
  vec3 baseDeep=mix(vec3(.024,.054,.078),vec3(.048,.070,.092),uSnow);
  vec3 deep=mix(baseDeep,uZenith*.34,0.24);
  deep+=vec3(0.024,0.038,0.046)*h0*distFade;
  vec3 col=mix(deep,skyRefl,clamp(fresnel*0.95,0.12,0.80));

  // Anisotropic sun/moon glitter path across the river (plus broad hazy winter sheen)
  vec3 halfVec=normalize(eye+uSunDir);
  float ndh=max(dot(N,halfVec),0.0);
  float sunVis=smoothstep(-0.08,0.12,uSunDir.y);
  float roughExp=mix(190.0,75.0,clamp(uWet*0.7+uSnow*0.55,0.0,1.0));
  float specTight=pow(ndh,roughExp)*(3.0-1.1*uWet)*sunVis;
  float specMid=pow(ndh,28.0)*(0.32+0.26*uSnow)*sunVis;
  float specBroad=pow(ndh,10.0)*(0.18+0.16*uSnow)*max(uGlow,0.35)*sunVis;
  col+=uSunColor*(specTight+specMid+specBroad)*(0.48+0.52*distFade);

  // Nighttime city-light reflections twinkling across ripples
  if(uLamps>0.05){
    float cityWave=wavesAt(p*vec2(0.09,0.52)+vec2(phase*0.18,-phase*0.42));
    float streak=pow(max(0.0,sin(vPos.x*0.042+h0*6.0)*0.5+0.5),16.0);
    float twinkle=pow(max(0.0,cityWave),3.0)*streak*uLamps*(0.2+0.8*fresnel);
    vec3 lampTint=mix(vec3(1.0,0.72,0.38),vec3(0.62,0.84,1.0),step(0.55,fract(vPos.x*0.013)));
    col+=lampTint*twinkle*0.65*(1.0-smoothstep(180.0,2200.0,r));
  }

  // Lightning flash reflection
  if(uLightning>0.005){
    col+=vec3(0.75,0.85,1.0)*uLightning*(0.3+0.7*fresnel);
  }

  // Seamless exponential fog matching scene.fog
  float fogF=1.0-exp(-uFogDensity*uFogDensity*r*r);
  col=mix(col,uFogColor,clamp(fogF,0.0,1.0));
  gl_FragColor=vec4(col,1.0);
}`
interface BridgeCar {
  mesh: T.Group
  spanIdx: number
  t: number
  speed: number
  dir: 1 | -1
  laneOffset: number
}
export class Rivers{
  private material:T.ShaderMaterial
  private mapped?:Riverside
  private disposed=false
  private sections:[number,number][]=[]
  private meshes:T.Mesh[]=[]
  private banks:Batch[]=[]
  private events:ReturnType<typeof spans>
  private current=new Map<number,Batch>()
  private c:Course
  private kit:Surfaces
  private scene:T.Scene
  private reflTarget?:T.WebGLRenderTarget
  private mirrorCam=new T.PerspectiveCamera()
  private reflMatrix=new T.Matrix4()
  private reflLook=new T.Vector3()
  private reflTargetPos=new T.Vector3()
  private reflTick=0
  private anyWaterVisible=false
  private bridgeCars:BridgeCar[]=[]
  private carGeos:T.BufferGeometry[]=[]
  private carMats:T.Material[]=[]
  constructor(c:Course,kit:Surfaces,scene:T.Scene){
    this.c=c;this.kit=kit;this.scene=scene;this.events=spans(c)
    this.material=new T.ShaderMaterial({vertexShader:waterVertex,fragmentShader:waterPixel,uniforms:{
      phase:{value:0},
      uSunDir:{value:new T.Vector3(0.6,0.35,0.7)},
      uSunColor:{value:new T.Color(0xfff0d4)},
      uZenith:{value:new T.Color(0x2b64b8)},
      uHorizonSun:{value:new T.Color(0xd4e6f7)},
      uHorizonAway:{value:new T.Color(0xc4dbf0)},
      uFogColor:{value:new T.Color(0xbed3e8)},
      uFogDensity:{value:0.00018},
      uGlow:{value:0.4},
      uLamps:{value:0.0},
      uLightning:{value:0.0},
      uWet:{value:0.0},
      uSnow:{value:0.0},
      uHasRefl:{value:0.0},
      uReflMap:{value:null},
      uReflMatrix:{value:this.reflMatrix},
    }})
    for(const [a,z] of c.track.water??[]){
      if(arakawa(c,(a+z)/2))continue
      this.sections.push([a,z])
      const p=c.frame((a+z)/2)
      const height=1.0
      const spanLen=Math.max(400,z-a-120)
      const water=new T.Mesh(new T.PlaneGeometry(4800,spanLen),this.material)
      water.rotation.set(-PI/2,p.yaw,0,'YXZ')
      water.position.set(p.x,height,p.z)
      this.meshes.push(water);scene.add(water)
      const bank=new Batch(c,kit,'Embankments')
      for(const o of [-1,1]){
        const bx=p.x+p.dx*o*(spanLen/2),bz=p.z+p.dz*o*(spanLen/2)
        // 철도 노반·터널 램프와 겹치지 않도록 선로 좌우(±22m)로 분리 배치
        const halfGap=22,wingW=2378,latDist=halfGap+wingW*.5
        for(const s of [-1,1]){
          const lx=-p.dz*s*latDist,lz=p.dx*s*latDist
          // 강 양안 계단식 둔치: 콘크리트 호안(2.1m) -> 잔디 둔치(2.3m) -> 적갈색 자전거도로(2.4m) -> 제방 옹벽/강변도로(4.2m)
          bank.block('base',bx+p.dx*o*4+lx,height+0.35,bz+p.dz*o*4+lz,wingW,1.5,8,0x767977,p.yaw)
          bank.block('base',bx+p.dx*o*20+lx,height+0.55,bz+p.dz*o*20+lz,wingW,1.5,26,0x466240,p.yaw)
          bank.block('base',bx+p.dx*o*34+lx,height+0.62,bz+p.dz*o*34+lz,wingW,1.5,4.5,0x8f5246,p.yaw)
          bank.block('base',bx+p.dx*o*38+lx,height+1.45,bz+p.dz*o*38+lz,wingW,3.0,2.4,0x8d908e,p.yaw)
          bank.block('base',bx+p.dx*o*48+lx,height+1.60,bz+p.dz*o*48+lz,wingW,3.2,18.0,0x42474e,p.yaw)
          bank.block('paint',bx+p.dx*o*37.4+lx,height+3.25,bz+p.dz*o*37.4+lz,wingW,0.75,0.45,0xb5b9bc,p.yaw)
        }
      }
      for(const s of [-1,1]){
        const x=p.x-p.dz*s*427,zPos=p.z+p.dx*s*427
        // 인접 한강 교량(잠실대교·올림픽대교 등): 실제 높이(~12m)에 맞춘 상판·교각·가로등
        bank.block('base',x,height+11.2,zPos,18,1.65,z-a+240,0x676b6a,p.yaw)
        bank.block('base',x-p.dz*8.6,height+12.2,zPos+p.dx*8.6,0.45,0.9,z-a+240,0x94989a,p.yaw)
        bank.block('base',x+p.dz*8.6,height+12.2,zPos-p.dx*8.6,0.45,0.9,z-a+240,0x94989a,p.yaw)
        for(let i=0;i<=z-a;i+=72){
          const dd=i-(z-a)*.5
          bank.block('base',x+p.dx*dd,height+5.1,zPos+p.dz*dd,11.5,11.2,4.4,0x80827f,p.yaw)
          bank.block('strip',x+p.dx*dd,height+16.6,zPos+p.dz*dd,0.35,0.45,1.2,0xffe4b5,p.yaw)
          bank.block('steel',x+p.dx*dd,height+14.1,zPos+p.dz*dd,0.22,5.0,0.22,0x737980,p.yaw)
        }
      }
      this.banks.push(bank.finish());scene.add(bank.group)
    }
    this.initBridgeTraffic()
  }
  private initBridgeTraffic(){
    const openSpans=this.events.map((q,idx)=>({q,idx})).filter(e=>!e.q.truss)
    if(!openSpans.length)return
    const bodyGeo=new T.BoxGeometry(1.88,0.86,4.35)
    const cabinGeo=new T.BoxGeometry(1.66,0.62,2.15)
    const headGeo=new T.BoxGeometry(0.38,0.18,0.08)
    this.carGeos.push(bodyGeo,cabinGeo,headGeo)
    const colors=[0x2c323b,0xd8dce0,0x5a6370,0x1f252d,0x8c949e,0x3a4a5e]
    const bodyMats=colors.map(col=>new T.MeshStandardMaterial({color:col,roughness:0.42,metalness:0.35}))
    const glassMat=new T.MeshStandardMaterial({color:0x1b2430,roughness:0.15,metalness:0.65})
    const headMat=new T.MeshBasicMaterial({color:new T.Color(2.4,2.2,1.8)})
    const tailMat=new T.MeshBasicMaterial({color:new T.Color(2.2,0.18,0.12)})
    this.carMats.push(...bodyMats,glassMat,headMat,tailMat)

    for(const {idx} of openSpans){
      for(let k=0;k<8;k++){
        const g=new T.Group()
        const body=new T.Mesh(bodyGeo,bodyMats[(idx*5+k)%bodyMats.length])
        body.position.y=0.58
        const cabin=new T.Mesh(cabinGeo,glassMat)
        cabin.position.set(0,1.26,-0.15)
        g.add(body,cabin)
        for(const s of [-0.62,0.62]){
          const hl=new T.Mesh(headGeo,headMat)
          hl.position.set(s,0.58,2.2)
          const tl=new T.Mesh(headGeo,tailMat)
          tl.position.set(s,0.58,-2.2)
          g.add(hl,tl)
        }
        g.visible=false
        this.scene.add(g)
        const dir:1|-1=k%2===0?1:-1
        this.bridgeCars.push({
          mesh:g,
          spanIdx:idx,
          t:(k+0.35)/8,
          speed:13.5+(k%3)*2.8,
          dir,
          laneOffset:dir>0?-4.85:-7.95,
        })
      }
    }
  }
  async load(){
    if(this.c.line.code!=='T')return
    const [data,atlas]=await Promise.all([riverData(),new T.TextureLoader().loadAsync('/art/riverside-trees.webp')])
    if(this.disposed){atlas.dispose();return}
    this.mapped=new Riverside(this.c,this.kit,this.material,data,atlas)
    this.scene.add(this.mapped.root)
  }
  renderReflection(renderer:T.WebGLRenderer,camera:T.PerspectiveCamera,highQuality:boolean){
    if(!this.anyWaterVisible||!highQuality){
      this.material.uniforms.uHasRefl.value=0
      return
    }
    this.reflTick++
    if(this.reflTarget&&this.reflTick%2===0)return
    const w=Math.max(128,Math.min(512,Math.round(renderer.domElement.width*0.35)))
    const h=Math.max(72,Math.min(288,Math.round(renderer.domElement.height*0.35)))
    if(!this.reflTarget){
      this.reflTarget=new T.WebGLRenderTarget(w,h,{
        type:T.HalfFloatType,
        minFilter:T.LinearFilter,
        magFilter:T.LinearFilter,
      })
      this.material.uniforms.uReflMap.value=this.reflTarget.texture
    }else if(this.reflTarget.width!==w||this.reflTarget.height!==h){
      this.reflTarget.setSize(w,h)
    }
    const waterY=1.0
    const mc=this.mirrorCam
    mc.fov=camera.fov
    mc.aspect=camera.aspect
    mc.near=camera.near
    mc.far=camera.far
    mc.position.set(camera.position.x,2*waterY-camera.position.y,camera.position.z)
    camera.getWorldDirection(this.reflLook)
    this.reflTargetPos.set(
      camera.position.x+this.reflLook.x*100,
      2*waterY-(camera.position.y+this.reflLook.y*100),
      camera.position.z+this.reflLook.z*100,
    )
    mc.up.set(0,1,0)
    mc.lookAt(this.reflTargetPos)
    mc.updateMatrixWorld()
    mc.updateProjectionMatrix()
    this.reflMatrix.multiplyMatrices(mc.projectionMatrix,mc.matrixWorldInverse)

    const visFlags=this.meshes.map(m=>m.visible)
    for(const m of this.meshes)m.visible=false
    const prevTarget=renderer.getRenderTarget()
    const prevShadow=renderer.shadowMap.autoUpdate
    renderer.shadowMap.autoUpdate=false
    try{
      renderer.setRenderTarget(this.reflTarget)
      renderer.clear()
      renderer.render(this.scene,mc)
      this.material.uniforms.uHasRefl.value=1
    }finally{
      renderer.shadowMap.autoUpdate=prevShadow
      renderer.setRenderTarget(prevTarget)
      for(let i=0;i<this.meshes.length;i++)this.meshes[i].visible=visFlags[i]
    }
  }
  update(d:number,time:number,mode:LightMode,env?:EnvParams,sunDir?:T.Vector3,fogColor?:T.Color,fogDensity?:number,lightning=0,wet=0,snow=0){
    this.mapped?.update(this.c.frame(d).x,mode==='day'?.9:mode==='dusk'?.36:.029)
    const u=this.material.uniforms
    u.phase.value=time%2056
    if(env){
      u.uSunColor.value.copy(env.sunColor)
      u.uZenith.value.copy(env.skyZenith)
      u.uHorizonSun.value.copy(env.skyHorizonSun)
      u.uHorizonAway.value.copy(env.skyHorizonAway)
      u.uGlow.value=env.glow
      u.uLamps.value=env.lamps
    }
    if(sunDir)u.uSunDir.value.copy(sunDir)
    if(fogColor)u.uFogColor.value.copy(fogColor)
    if(fogDensity!==undefined)u.uFogDensity.value=fogDensity
    u.uLightning.value=lightning
    u.uWet.value=wet
    u.uSnow.value=snow
    const deepUnderground=this.c.tunnel(d)&&this.c.tunnel(d+25)&&this.c.tunnel(d-25)
    this.anyWaterVisible=false
    for(let i=0;i<this.meshes.length;i++){
      const [a,b]=this.sections[i]
      const visible=!deepUnderground&&a<d+1200&&b>d-1200
      this.meshes[i].visible=this.banks[i].group.visible=visible
      if(visible)this.anyWaterVisible=true
    }
    this.events.forEach((q,i)=>{
      const shown=q.a<d+(q.truss?830:475)&&q.b>d-(q.truss?670:335)
      if(shown&&!this.current.has(i)){
        const bridge=structure(this.c,this.kit,q.a,q.b,q.truss)
        this.current.set(i,bridge);this.scene.add(bridge.group)
      }else if(!shown&&this.current.has(i)){
        this.current.get(i)!.dispose();this.current.delete(i)
      }
    })
    // Update animated cars on parallel bridge roadway
    for(const car of this.bridgeCars){
      const q=this.events[car.spanIdx]
      const shown=this.current.has(car.spanIdx)
      car.mesh.visible=shown
      if(!shown)continue
      const spanLen=Math.max(10,q.b-q.a)
      const uPos=((car.t+(time*car.speed*car.dir)/spanLen)%1+1)%1
      const posD=q.a+uPos*spanLen
      const xGap=Math.min(0,gapAt(this.c,posD))
      const p=this.c.place(posD,xGap+car.laneOffset,-0.12)
      car.mesh.position.set(p.x,p.y,p.z)
      car.mesh.rotation.set(p.pitch,p.yaw+(car.dir>0?0:PI),0,'YXZ')
    }
  }
  dispose(){
    this.disposed=true
    this.mapped?.dispose()
    this.reflTarget?.dispose()
    this.material.dispose()
    for(const water of this.meshes){water.removeFromParent();water.geometry.dispose()}
    for(const b of this.banks)b.dispose()
    for(const b of this.current.values())b.dispose()
    this.current.clear()
    for(const car of this.bridgeCars)car.mesh.removeFromParent()
    for(const g of this.carGeos)g.dispose()
    for(const m of this.carMats)m.dispose()
    this.bridgeCars.length=0
  }
}
