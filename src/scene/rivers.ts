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
    // 실제 서울 2호선 잠실철교·당산철교: 탁 트인 오픈형 한강 철교 (하부 판형 거더 + 교각/쇄빙선 + 조밀한 수직 안전 난간)
    const pitch=12
    const count=Math.max(40,Math.round((end-start)/pitch))
    const step=(end-start)/count
    const girder=0x525c64,railColor=0xd4d7db,postColor=0xadb4ba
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
      // 36m 간격 콘크리트 교각 + 코핑 + 쇄빙선
      if(i>0 && i%3===0){
        b.box('base',a,x*.5,-1.65,span+6.8,0.52,1.9,0x85847e)
        const above=Math.max(4.5,c.frame(a).y+2.5)
        b.box('base',a,x*.5,-1.9-above*.5,span+4.2,above,2.25,0x9e9a91)
        for(const s of [-1,1]){
          const nose=s<0?minX-2.2-span*.15:maxX+2.2+span*.15
          b.box('base',a,nose,-1.9-above*.5,2.6,above*0.82,1.45,0x8d8980,Math.PI/4)
        }
      }
    }
  }
  return b.finish()
}
const waterVertex=`
varying vec3 vPos;
void main(){
  vec4 p=modelMatrix*vec4(position,1.);
  vPos=p.xyz;
  gl_Position=projectionMatrix*viewMatrix*p;
}`
const waterPixel=`
varying vec3 vPos;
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
float waveHeight(vec2 p, float footprint){
  float swell=wavesAt(p*vec2(.048,.28)+vec2(-phase*.11,phase*.36));
  float a=wavesAt(p*vec2(.26,1.95)+vec2(phase*.32,-phase*.74));
  float b=wavesAt(p*vec2(1.05,5.4)+vec2(-phase*.28,phase*1.38));
  float h=(swell-.5)*.42*(1.-smoothstep(2.5,16.,footprint));
  h+=(a-.5)*.46*(1.-smoothstep(.35,2.4,footprint));
  h+=(b-.5)*.22*(1.-smoothstep(.08,.55,footprint));
  return h;
}
void main(){
  vec3 toEye=cameraPosition-vPos;
  float r=length(toEye);
  vec3 eye=toEye/max(r,1e-4);
  vec2 p=mat2(.73,-.68,.68,.73)*vPos.xz;
  float footprint=length(fwidth(p));
  float eps=0.35;
  float h0=waveHeight(p,footprint);
  float hx=waveHeight(p+vec2(eps,0.0),footprint);
  float hz=waveHeight(p+vec2(0.0,eps),footprint);
  float distFade=1.-smoothstep(90.,900.,r);
  vec3 nLocal=normalize(vec3((h0-hx)*2.2*distFade,1.0,(h0-hz)*2.2*distFade));
  vec3 N=normalize(vec3(nLocal.x*.73+nLocal.z*.68,nLocal.y,-nLocal.x*.68+nLocal.z*.73));

  // Schlick Fresnel reflection of live sky dome colors
  float ndv=max(dot(N,eye),0.0);
  float fresnel=0.03+0.97*pow(1.0-ndv,4.6);
  vec3 refl=reflect(-eye,N);
  refl.y=max(refl.y,0.0);
  vec2 sunFlat=normalize(uSunDir.xz+vec2(1e-5,0.0));
  vec2 reflFlat=normalize(refl.xz+vec2(1e-5,0.0));
  float toward=pow(max(dot(reflFlat,sunFlat)*0.5+0.5,0.0),3.0);
  vec3 horizon=mix(uHorizonAway,uHorizonSun,toward);
  vec3 skyRefl=mix(horizon,uZenith,smoothstep(0.0,0.48,refl.y));

  // Deep Han River water body tinted slightly by ambient sky
  vec3 deep=mix(vec3(.028,.055,.075),uZenith*.36,0.28);
  deep+=vec3(0.015,0.025,0.03)*h0*distFade;
  vec3 col=mix(deep,skyRefl,clamp(fresnel*1.08,0.08,0.96));

  // Anisotropic sun/moon glitter path across the river
  vec3 halfVec=normalize(eye+uSunDir);
  float ndh=max(dot(N,halfVec),0.0);
  float sunVis=smoothstep(-0.08,0.12,uSunDir.y);
  float specTight=pow(ndh,190.0)*3.2*sunVis;
  float specBroad=pow(ndh,18.0)*0.22*uGlow*sunVis;
  col+=uSunColor*(specTight+specBroad)*(0.45+0.55*distFade);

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
        // 철도 노반·터널 램프와 겹치지 않도록 선로 좌우(±18m)로 분리 배치
        const halfGap=18,wingW=2382,latDist=halfGap+wingW*.5
        for(const s of [-1,1]){
          const lx=-p.dz*s*latDist,lz=p.dx*s*latDist
          // 강 양안 콘크리트 호안 및 잔디 둔치 (육지 지반은 cityscape.floor가 y=1.12m에서 일관되게 처리)
          bank.block('base',bx+lx,height+0.05,bz+lz,wingW,0.45,6,0x696a68,p.yaw)
          bank.block('base',bx+p.dx*o*11+lx,height+0.02,bz+p.dz*o*11+lz,wingW,0.4,18,0x496144,p.yaw)
        }
      }
      for(const s of [-1,1]){
        const x=p.x-p.dz*s*427,zPos=p.z+p.dx*s*427
        bank.block('base',x,height+4.2,zPos,16,1.45,z-a+220,0x676b6a,p.yaw)
        bank.block('base',x-p.dz*7.6,height+5.1,zPos+p.dx*7.6,0.4,0.8,z-a+220,0x94989a,p.yaw)
        bank.block('base',x+p.dz*7.6,height+5.1,zPos-p.dx*7.6,0.4,0.8,z-a+220,0x94989a,p.yaw)
        for(let i=0;i<=z-a;i+=65){
          const dd=i-(z-a)*.5
          bank.block('base',x+p.dx*dd,height+1.8,zPos+p.dz*dd,10,5.2,4.2,0x80827f,p.yaw)
          bank.block('strip',x+p.dx*dd,height+9.2,zPos+p.dz*dd,0.3,0.4,1.2,0xffe4b5,p.yaw)
          bank.block('steel',x+p.dx*dd,height+6.9,zPos+p.dz*dd,0.18,4.6,0.18,0x737980,p.yaw)
        }
      }
      this.banks.push(bank.finish());scene.add(bank.group)
    }
  }
  async load(){
    if(this.c.line.code!=='T')return
    const [data,atlas]=await Promise.all([riverData(),new T.TextureLoader().loadAsync('/art/riverside-trees.webp')])
    if(this.disposed){atlas.dispose();return}
    this.mapped=new Riverside(this.c,this.kit,this.material,data,atlas)
    this.scene.add(this.mapped.root)
  }
  update(d:number,time:number,mode:LightMode,env?:EnvParams,sunDir?:T.Vector3,fogColor?:T.Color,fogDensity?:number,lightning=0){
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
    const deepUnderground=this.c.tunnel(d)&&this.c.tunnel(d+25)&&this.c.tunnel(d-25)
    for(let i=0;i<this.meshes.length;i++){
      const [a,b]=this.sections[i]
      const visible=!deepUnderground&&a<d+1200&&b>d-1200
      this.meshes[i].visible=this.banks[i].group.visible=visible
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
  }
  dispose(){
    this.disposed=true
    this.mapped?.dispose()
    this.material.dispose()
    for(const water of this.meshes){water.removeFromParent();water.geometry.dispose()}
    for(const b of this.banks)b.dispose()
    for(const b of this.current.values())b.dispose()
    this.current.clear()
  }
}
