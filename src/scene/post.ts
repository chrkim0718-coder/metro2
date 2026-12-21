import * as T from 'three'
import {FullScreenQuad} from 'three/addons/postprocessing/Pass.js'
const vertexShader=`varying vec2 vUv; void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`
const occlusion=`
uniform sampler2D zMap;
uniform vec2 px;
uniform vec2 planes;
uniform float radius;
varying vec2 vUv;
float h(vec2 p){return fract(52.982*(fract(dot(p,vec2(.06711056,.00583715)))));}
float z(vec2 p){
  float v=textureLod(zMap,p,0.).x;
  return planes.x*planes.y/(planes.y-v*(planes.y-planes.x));
}
// Screen-space contact shading, with a bounded physical radius.
// Reject discontinuities rather than darkening the far tunnel behind handrails.
float cavity(vec2 p) {
  float a=z(p);
  if(a>46.)return 1.;
  float window=clamp(radius/a,3.,57.);
  float result=0.;
  float rand=h(floor(p/px));
  vec2 d=vec2(cos(rand*6.283),sin(rand*6.283));
  mat2 turn=mat2(-.73736888,.67549029,-.67549029,-.73736888);
  for(int i=0;i<12;i++){
    float x=(float(i)+.68)/12.;
    float rad=1.35+window*x*x;
    vec2 delta=d*rad*px;
    float pos=a-z(p+delta);
    float neg=a-z(p-delta);
    float bias=a*.00075+.0004;
    float r=rad*a*px.y*.84;
    float lo=clamp((pos-bias)/(r+.0001),-1.,1.);
    float hi=clamp((neg-bias)/(r+.0001),-1.,1.);
    float occ=max(0.,lo+hi);
    float dist=min(pos>0.?pos:1.,neg>0.?neg:1.);
    result+=occ*(1.-smoothstep(.085,.48,dist));
    d=turn*d;
  }
  return clamp(1.-result*.084,.35,1.);
}

void main(){
  float ao=cavity(vUv);
  float depth=log2(1.+min(50.,z(vUv)))/6.;
  gl_FragColor=vec4(ao,depth,0.,1.);
}`
const post=`
uniform sampler2D frame;
uniform sampler2D halo;
uniform sampler2D occlusionMap;
uniform sampler2D zMap;
uniform vec2 px;
uniform vec2 planes;
uniform float exposure;
uniform float fx;
uniform float uTunnel;
uniform float uSpeed;
uniform float uCab;
uniform float uWet;
uniform float uRainTime;
uniform float uWiperAngle;
uniform float uWiperActive;
varying vec2 vUv;
float h(vec2 p){return fract(52.982*(fract(dot(p,vec2(.06711056,.00583715)))));}
float hash21(vec2 p){
  vec3 t=fract(p.xyx*vec3(.1031,.1030,.0973));
  t+=dot(t,t.yzx+31.33);
  return fract((t.x+t.y)*t.z);
}
// Procedural organic glass raindrop beads with subtle gravity drift & lensing normal
vec3 glassBead(vec2 p,float scale,float t){
  vec2 a=p*scale;
  vec2 grid=floor(a);
  vec2 f=fract(a)-.5;
  vec2 rng=vec2(hash21(grid+.13),hash21(grid*1.411+2.81));
  // Organic jitter within cell + gentle gravity wobble
  f+=(rng-.5)*.64;
  f.y+=.08*sin(4.1*rng.x+t*.65);
  f.x+=.035*cos(3.3*rng.y+t*.45);
  f.y*=.86;
  float radius=mix(.020,.118,pow(hash21(grid+3.47),2.15));
  float d=length(f)/radius;
  float mask=(1.-smoothstep(.70,1.04,d))*smoothstep(.48,.68,rng.x);
  return vec3(f*mask/max(radius,.001),mask);
}
float linearZ(vec2 p){
  float v=textureLod(zMap,p,0.).x;
  return planes.x*planes.y/(planes.y-v*(planes.y-planes.x));
}
// Only average contact light, never the underlying colours. Depth in
// the green channel keeps thin poles and straps clear of the background.
float filterAO(vec2 tc){
  vec2 center=texture2D(occlusionMap,tc).rg;
  if(center.y>.92)return 1.;
  float sum=center.x*1.5,weight=1.5;
  for(int i=-2;i<=2;i++)for(int j=-2;j<=2;j++){
    int d=i*i+j*j;
    if(d==0||d>5)continue;
    vec2 sampleAO=texture2D(occlusionMap,tc+vec2(float(i),float(j))*px).rg;
    float dz=220.*(sampleAO.y-center.y);
    float w=1./((1.+.33*float(d))*(1.+dz*dz));
    sum+=sampleAO.x*w;
    weight+=w;
  }
  return sum/weight;
}
vec3 curve(vec3 x){
  // Filmic highlight roll-off with a low black toe and restrained saturation.
  x=max(x,vec3(0.));
  return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);
}
void main(){
  vec2 tc=vUv;
  vec2 v=(tc-.5);
  float rawDepth=linearZ(tc);
  // GPU refractive windshield raindrops in cab view (depth > 1.85 cleanly excludes dashboard & cab pillars)
  vec3 rainDrop=vec3(0.);
  if(uCab>.5&&uWet>.005&&rawDepth>1.85){
    float aspect=px.y/max(px.x,.00001);
    vec2 sp=vec2((tc.x-.5)*aspect,tc.y-.5);
    float glassFade=smoothstep(1.85,2.4,rawDepth)*smoothstep(.02,.08,tc.y)*smoothstep(.98,.92,tc.y);
    // Compute wiped-clear factor for dual front wipers anchored near lower windshield
    float clearFactor=0.;
    if(uWiperActive>.05){
      for(int w=0;w<2;w++){
        float anchorX=w==0?-.32:.32;
        vec2 loc=sp-vec2(anchorX,-.48);
        float r=length(loc);
        float ang=atan(loc.x,max(.001,loc.y));
        float inBand=(1.-smoothstep(.76,.82,r))*smoothstep(.08,.14,r)*smoothstep(-.86,-.78,ang)*(1.-smoothstep(.54,.62,ang));
        // Softly cleared trail around and behind the sweeping wiper blade
        float bladeDist=abs(ang-uWiperAngle);
        float freshClear=1.-smoothstep(.04,.58,bladeDist);
        clearFactor=max(clearFactor,inBand*(.52+.42*freshClear)*uWiperActive);
      }
    }
    float dropAmt=uWet*glassFade*(1.-.88*clearFactor);
    if(dropAmt>.005){
      // Slow downward gravity creep mixed with subtle speed-driven upward/outward drift
      float driftY=uRainTime*(.022-.0018*min(uSpeed,18.));
      vec2 sp1=sp+vec2(0.,driftY);
      vec2 sp2=sp+vec2(2.71,driftY*.55+1.37);
      rainDrop=glassBead(sp1,16.5,uRainTime)+glassBead(sp2,34.0,uRainTime*.82)*.58;
      rainDrop*=dropAmt;
      vec2 refracted=clamp(tc+rainDrop.xy*vec2(.011,.017),.002,.998);
      if(linearZ(refracted)>1.65)tc=refracted;
    }
  }
  float depth=linearZ(tc);
  vec3 hdr=texture2D(frame,tc).rgb;
  // Subtle radial speed blur at outer viewport edges (masked off near cab interior)
  float speedAmt=smoothstep(9.,26.,uSpeed)*smoothstep(1.8,5.5,depth);
  float edgeMask=smoothstep(.36,.78,length(v))*speedAmt;
  if(edgeMask>.005){
    vec2 stepV=v*edgeMask*.014;
    hdr=(hdr
      +texture2D(frame,clamp(tc-stepV,.002,.998)).rgb
      +texture2D(frame,clamp(tc-stepV*2.,.002,.998)).rgb
      +texture2D(frame,clamp(tc-stepV*3.,.002,.998)).rgb)*.25;
  }
  vec3 glow=texture2D(halo,tc).rgb;
  float ao=fx>.5?filterAO(tc):1.;
  hdr=hdr*ao+glow*.201;
  // Volumetric headlight cone scattering in tunnels (depth-bounded single scattering)
  if(uTunnel>.005){
    float reach=max(0.,depth-1.4);
    float scatter=1.-exp(-reach*.046);
    vec2 cone=(tc-vec2(.5,.43))*vec2(1.25,1.95);
    float beam=exp(-dot(cone,cone)*4.8);
    float wide=exp(-dot(cone,cone)*1.15)*.26;
    hdr+=vec3(.96,.93,.85)*(beam*.14+wide*.08)*scatter*uTunnel;
  }
  // Subtle laminated windshield ghost reflection in cab inside tunnels/night
  if(uCab>.5&&uTunnel>.1&&depth>2.5){
    float glassMask=smoothstep(.56,.22,tc.y)*smoothstep(.02,.18,tc.y)*smoothstep(.48,.2,abs(v.x));
    vec2 reflUv=vec2(tc.x,clamp(.38-tc.y*.42,.02,.4));
    vec3 dash=texture2D(frame,reflUv).rgb;
    hdr+=dash*glassMask*uTunnel*.045;
  }
  hdr*=exposure*(1.04-.76*dot(v,v));
  hdr*=vec3(1.,1.008,1.025);
  // Subtle optical shading & warm/sky specular glint on refractive windshield beads
  if(rainDrop.z>.005){
    hdr*=1.-.18*rainDrop.z+.12*rainDrop.y;
    float spec=pow(clamp(dot(normalize(vec3(rainDrop.xy,.45)),normalize(vec3(.55,-.75,.38))),0.,1.),6.);
    hdr+=vec3(.92,.96,1.)*spec*rainDrop.z*.45;
  }
  vec3 c=curve(hdr);
  float l=dot(c,vec3(.2126,.7152,.0722));
  c=mix(vec3(l),c,1.048);
  c+=(vec3(-.003,.001,.006)*(1.-l));
  gl_FragColor=vec4(max(c,vec3(.0012)),1.);
  #include <colorspace_fragment>
  gl_FragColor.rgb+=(h(tc/px)-.5)*.0095;
}`
const bright=`
uniform sampler2D inputFrame;
uniform vec2 pixel;
varying vec2 vUv;
vec3 a(vec2 tc){
  vec3 s=min(texture2D(inputFrame,tc).rgb,vec3(12.));
  float intensity=dot(s,vec3(.26,.56,.18));
  return s*smoothstep(.81,1.74,intensity);
}
void main(){
  vec3 x=a(vUv+pixel*vec2(-1.,-1.))+a(vUv+pixel*vec2(1.,1.))+a(vUv+pixel*vec2(1.,-1.))+a(vUv+pixel*vec2(-1.,1.));
  gl_FragColor=vec4(x*.25,1.);
}`
const blur=`
uniform sampler2D inputFrame;
uniform vec2 delta;
varying vec2 vUv;
void main(){
  vec3 col=texture2D(inputFrame,vUv).rgb*.19648255;
  col+=(texture2D(inputFrame,vUv+delta*1.4117647).rgb+texture2D(inputFrame,vUv-delta*1.4117647).rgb)*.296906965;
  col+=(texture2D(inputFrame,vUv+delta*3.2941176).rgb+texture2D(inputFrame,vUv-delta*3.2941176).rgb)*.09447040;
  col+=(texture2D(inputFrame,vUv+delta*5.1764706).rgb+texture2D(inputFrame,vUv-delta*5.1764706).rgb)*.01038136;
  gl_FragColor=vec4(col,1.);
}`
export class Film {
  private main:T.WebGLRenderTarget
  private a:T.WebGLRenderTarget
  private b:T.WebGLRenderTarget
  private ao:T.WebGLRenderTarget
  private contact:T.ShaderMaterial
  private radiance?:T.WebGLCubeRenderTarget
  private probeCam?:T.CubeCamera
  private dissolve=new T.ShaderMaterial({
    name:'Station radiance',side:T.BackSide,blending:T.NoBlending,depthTest:false,depthWrite:false,
    vertexShader:T.ShaderLib.cube.vertexShader,
    uniforms:{baseEnv:{value:null},platformEnv:{value:null},weight:{value:0},lod:{value:0},yaw:{value:new T.Vector2()}},
    fragmentShader:`
      uniform samplerCube baseEnv,platformEnv;
      uniform float weight,lod;
      uniform vec2 yaw;
      varying vec3 vWorldDirection;
      void main(){
        vec3 ray=vWorldDirection;
        vec3 world=vec3(yaw.x*ray.x-yaw.y*ray.z,ray.y,yaw.y*ray.x+yaw.x*ray.z);
        gl_FragColor=mix(textureLod(baseEnv,world,lod),textureLod(platformEnv,ray,lod),weight);
      }`
  })
  private probeBox=new T.Mesh(new T.BoxGeometry(5,5,5),this.dissolve)
  private result:T.ShaderMaterial
  private glow:T.ShaderMaterial
  private gauss:T.ShaderMaterial
  private quad:FullScreenQuad
  private renderer:T.WebGLRenderer
  private hdr:boolean
  private high=true
  exposure=.8
  tunnel=0
  speed=0
  cab=0
  wet=0
  rainTime=0
  wiperAngle=-0.18
  wiperActive=0
  get colorSpace(){return this.hdr?'HDR':'SDR'}
  constructor(renderer:T.WebGLRenderer){
    this.renderer=renderer
    this.hdr=renderer.extensions.has('EXT_color_buffer_float')
    const type=this.hdr?T.HalfFloatType:T.UnsignedByteType
    this.main=new T.WebGLRenderTarget(16,16,{type,depthTexture:new T.DepthTexture(16,16,T.UnsignedIntType)})
    this.a=new T.WebGLRenderTarget(4,4,{type,depthBuffer:false})
    this.b=this.a.clone()
    this.ao=new T.WebGLRenderTarget(16,16,{type,format:T.RGFormat,depthBuffer:false,
      minFilter:T.NearestFilter,magFilter:T.NearestFilter})
    this.contact=new T.ShaderMaterial({vertexShader,fragmentShader:occlusion,depthTest:false,depthWrite:false,uniforms:{
      zMap:{value:this.main.depthTexture},px:{value:new T.Vector2()},planes:{value:new T.Vector2()},radius:{value:36}
    }})
    this.result=new T.ShaderMaterial({vertexShader,fragmentShader:post,depthTest:false,depthWrite:false,uniforms:{
      frame:{value:this.main.texture},halo:{value:this.a.texture},occlusionMap:{value:this.ao.texture},
      zMap:{value:this.main.depthTexture},planes:{value:new T.Vector2(.1,2000)},
      exposure:{value:1},fx:{value:1},px:{value:new T.Vector2()},
      uTunnel:{value:0},uSpeed:{value:0},uCab:{value:0},
      uWet:{value:0},uRainTime:{value:0},uWiperAngle:{value:-0.18},uWiperActive:{value:0},
    }})
    this.glow=new T.ShaderMaterial({vertexShader,fragmentShader:bright,depthTest:false,depthWrite:false,uniforms:{
      inputFrame:{value:this.main.texture},pixel:{value:new T.Vector2()}
    }})
    this.gauss=new T.ShaderMaterial({vertexShader,fragmentShader:blur,depthTest:false,depthWrite:false,uniforms:{
      inputFrame:{value:this.a.texture},delta:{value:new T.Vector2()}
    }})
    this.quad=new FullScreenQuad(this.result)
  }
  resize(w:number,h:number,high:boolean,samples:number){
    const msaa=Math.min(this.renderer.capabilities.maxSamples,samples)
    if(this.main.samples!==msaa){this.main.dispose();this.main.samples=msaa}
    this.high=high
    this.main.setSize(w,h)
    this.a.setSize(Math.max(1,w>>2),Math.max(1,h>>2));this.b.setSize(this.a.width,this.a.height)
    this.result.uniforms.px.value.set(1/w,1/h)
    this.ao.setSize(high?w:1,high?h:1)
    this.contact.uniforms.radius.value=h*.085
    this.contact.uniforms.px.value.set(1/w,1/h)
    this.glow.uniforms.pixel.value.set(1/w,1/h)
  }
  /** Blend already-filtered radiance at each roughness level only while
   * crossing the station boundary. Match the approach map's direction
   * exactly so it does not rotate when the blend begins. */
  blendProbe(base:T.WebGLCubeRenderTarget,station:T.WebGLCubeRenderTarget,t:number,angle=0){
    if(t<=0)return base.texture
    if(t>=1)return station.texture
    if(!this.radiance){
      const target=this.radiance=new T.WebGLCubeRenderTarget(base.width,{
        type:T.HalfFloatType,colorSpace:T.LinearSRGBColorSpace,depthBuffer:false,
        minFilter:T.LinearMipmapLinearFilter,generateMipmaps:false
      })
      target.texture.mipmaps=base.texture.mipmaps.slice()
      target.texture.isPMREMTexture=true
      this.probeCam=new T.CubeCamera(1,10,target)
    }
    const u=this.dissolve.uniforms,target=this.radiance
    u.baseEnv.value=base.texture;u.platformEnv.value=station.texture;u.weight.value=t
    u.yaw.value.set(Math.cos(angle),Math.sin(angle))
    for(let lod=0;lod<target.texture.mipmaps.length;lod++){
      const side=target.width>>lod
      target.viewport.set(0,0,side,side)
      u.lod.value=this.probeCam!.activeMipmapLevel=lod
      this.dissolve.uniformsNeedUpdate=true
      this.probeCam!.update(this.renderer,this.probeBox)
    }
    target.viewport.set(0,0,target.width,target.height)
    return target.texture
  }
  prepare(scene:T.Scene,camera:T.PerspectiveCamera){
    // Match the linear offscreen target. Compiling on the default sRGB
    // framebuffer creates a second, unused material variant.
    const renderer=this.renderer,previous=renderer.getRenderTarget()
    renderer.setRenderTarget(this.main)
    try{return renderer.compileAsync(scene,camera)}
    finally{renderer.setRenderTarget(previous)}
  }
  render(scene:T.Scene,camera:T.PerspectiveCamera){
    const r=this.renderer
    r.info.reset()
    r.setRenderTarget(this.main)
    r.render(scene,camera)
    r.setRenderTarget(this.a)
    this.quad.material=this.glow;this.quad.render(r)
    const u=this.gauss.uniforms
    this.quad.material=this.gauss
    for(const k of this.high?[.8,2.4]:[1.5]){
      u.inputFrame.value=this.a.texture;u.delta.value.set(k/this.a.width,0)
      r.setRenderTarget(this.b);this.quad.render(r)
      u.inputFrame.value=this.b.texture;u.delta.value.set(0,k/this.a.height)
      r.setRenderTarget(this.a);this.quad.render(r)
    }
    const v=this.result.uniforms
    if(this.high){
      this.contact.uniforms.planes.value.set(camera.near,camera.far)
      r.setRenderTarget(this.ao)
      this.quad.material=this.contact;this.quad.render(r)
    }
    v.exposure.value=this.exposure;v.fx.value=Number(this.high)
    v.planes.value.set(camera.near,camera.far)
    v.uTunnel.value=this.tunnel
    v.uSpeed.value=this.speed
    v.uCab.value=this.cab
    v.uWet.value=this.wet
    v.uRainTime.value=this.rainTime
    v.uWiperAngle.value=this.wiperAngle
    v.uWiperActive.value=this.wiperActive
    r.setRenderTarget(null)
    this.quad.material=this.result;this.quad.render(r)
  }
  dispose(){
    this.radiance?.dispose();this.dissolve.dispose();this.probeBox.geometry.dispose()
    for(const t of [this.main,this.a,this.b,this.ao,this.contact,this.result,this.glow,this.gauss,this.quad])t.dispose()
  }
}
