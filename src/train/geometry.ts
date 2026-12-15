import { BufferAttribute, BufferGeometry, Color, Float32BufferAttribute, Group, Material, Mesh } from 'three'

export type V = [number, number, number]
export type UV = [number, number]
export type Rect = [number, number, number, number]
export type Surface = (x: number, y: number) => V
export type Finish = readonly [number, number, number, number] // roughness, metal, indirect illumination, texture
export const paint: Finish = [.255, .13, .045, 1]
export const alloy: Finish = [.38, .58, .047, 2]
export const chrome: Finish = [.19, .84, .065, 2]
export const trim: Finish = [.32, .52, .046, 2]
export const enamel: Finish = [.49, .08, .045, 0]
export const rubber: Finish = [.69, .025, .035, 7]
export const window: Finish = [.085, .13, .018, 0]
export const lining: Finish = [.355, .038, .69, 15]
export const gel: Finish = [.3, .14, .52, 0]
export const rail: Finish = [.175, .84, .27, 2]
export const upholstery: Finish = [.82, .02, .8, 3]
export const vinyl: Finish = [.35, .08, .67, 4]
export const plank: Finish = [.39, .035, .64, 5]
export const desk: Finish = [.51, .08, .19, 6]
export const control: Finish = [.34, .075, .34, 7]
export const light: Finish = [.25, .025, 2.2, 0]
export const led: Finish = [.22, .02, 7.5, 0]
export const doorLamp: Finish = [.22, .02, 1.5, 8]
export const loop: Finish = [.28, .11, .52, 9]
export const rearLamp: Finish = [.22, .02, 1.5, 10]
export const strap: Finish = [.53, .03, .58, 9]
const reverseLoop: Finish = [.28, .11, .52, 12]
const reverseStrap: Finish = [.53, .03, .58, 12]
export const sticker: Finish = [.5, .02, .54, 0]
export const monitor: Finish = [.31, .02, 1.5, 0]
export const board: Finish = [.53, .025, .22, 0]
export const glyph: Finish = [.36, .33, .16, 0]
export const glassNote: Finish = [.57, .02, .51, 11]
export const ink: Finish = [.51, .05, .10, 0]
export const pane: Finish = [.09, .01, .01, 0]
export const frit: Finish = [.26, .015, .01, 13]
export const kinds = ['body','glass','atlas','screen'] as const
export type Kind = typeof kinds[number]
export type Coatings = Record<Kind,Material>
export const TAU = Math.PI*2
export const sides = [-1, 1] as const
export const white = 0xffffff
export const mix = (a:number,b:number,t:number) => a+(b-a)*t
export const clamp = (n:number,lo=0,hi=1) => Math.min(hi,Math.max(lo,n))
export const along = (a:V,b:V,t:number):V => [mix(a[0],b[0],t),mix(a[1],b[1],t),mix(a[2],b[2],t)]
const minus = (a:V,b:V):V => [a[0]-b[0],a[1]-b[1],a[2]-b[2]]
const cross = (a:V,b:V):V => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const unit = (v:V):V => {
  const n = Math.hypot(...v) || 1
  return [v[0]/n,v[1]/n,v[2]/n]
}
export const sideAt = (x:number):Surface => (z,y) => [x,y,z]
export const flatAt = (z:number):Surface => (x,y) => [x,y,z]
export const topAt = (y:number):Surface => (x,z) => [x,y,z]
export const tint = (c:number,f:number) => {
  const a = Math.min(255, Math.round(((c>>16)&255)*f)), b = Math.min(255,Math.round(((c>>8)&255)*f)), d = Math.min(255,Math.round((c&255)*f))
  return a<<16|b<<8|d
}
export function rounded(x:number,y:number,w:number,h:number,r:number,steps=5):UV[] {
  const out:UV[]=[]
  r=Math.min(r,w/2,h/2)
  for (let i=0;i<4;i++) {
    const cx=x+(i===0||i===3?1:-1)*(w/2-r), cy=y+(i<2?1:-1)*(h/2-r)
    for(let j=0;j<=steps;j++) {
      const a=(i+j/steps)*Math.PI/2
      out.push([cx+r*Math.cos(a),cy+r*Math.sin(a)])
    }
  }
  return out
}

const rgb = new Map<number,V>()
function linear(c:number):V {
  if (!rgb.has(c)) {
    const s=new Color(c)
    rgb.set(c,[s.r,s.g,s.b])
  }
  return rgb.get(c)!
}
class Packed {
  pos:number[]=[]
  norm:number[]=[]
  uv:number[]=[]
  colors:number[]=[]
  style:number[]=[]
  motion:number[]=[]
  index:number[]=[]
  vertex(v:V,n:V,tex:UV,c:number,f:Finish,move:UV,k=1) {
    const [r,g,b]=linear(c)
    this.pos.push(...v)
    this.norm.push(...n)
    this.uv.push(...tex)
    this.colors.push(r*k,g*k,b*k)
    this.style.push(...f)
    this.motion.push(...move)
  }
  geometry() {
    const g=new BufferGeometry()
    g.setAttribute('position',new Float32BufferAttribute(this.pos,3))
    g.setAttribute('normal',new BufferAttribute(new Int16Array(this.norm.map(n=>Math.round(n*32767))),3,true))
    g.setAttribute('color',new BufferAttribute(new Uint8Array(this.colors.map(n=>Math.round(clamp(n)*255))),3,true))
    g.setAttribute('railFinish',new BufferAttribute(new Uint8Array(this.style.map((n,i)=>Math.round(n*([255,255,32,1][i%4])))),4,false))
    g.setAttribute('railSlide',new BufferAttribute(new Int16Array(this.motion.map(n=>Math.round(n*32767))),2,true))
    g.setAttribute('uv',new Float32BufferAttribute(this.uv,2))
    g.setIndex(this.index)
    g.computeBoundingBox()
    g.computeBoundingSphere()
    return g
  }
}

const blankUV:UV=[0,0]
const corners:UV[]=[[0,1],[1,1],[1,0],[0,0]]
const vertexWeights=[1,1,1,1]
/**
 * Pack each shell into four draw calls. Door leaves carry a signed displacement
 * in local metres, evaluated on the GPU. No per-window or per-strap Object3D.
 */
export class CoachMesh {
  private data={body:new Packed(),glass:new Packed(),atlas:new Packed(),screen:new Packed()}
  slide:UV=[0,0]
  constructor(public detailed=true,public distant=false,private reversed=false) {}
  build(coatings:Coatings,name:string) {
    const group=new Group()
    group.name=name
    for (const kind of kinds) {
      const buffer=this.data[kind]
      if(!buffer.index.length) continue
      const part=new Mesh(buffer.geometry(),coatings[kind])
      part.name=name+' / '+kind
      part.castShadow=kind==='body'&&!this.distant
      part.receiveShadow=kind==='body'
      group.add(part)
    }
    return group
  }

  /** Indexed Blender mesh. Local X spans one seat, Y points from the window
   * towards the aisle, Z is measured from the floor. Reflecting the left/right
   * bench changes the sign of the determinant, hence the swapped winding. */
  upholsteredPad(data:readonly [number[],number[]],color:number,side:number,half:number,
                 floor:number,start:number,end:number) {
    const [vertices,faces]=data,pack=this.data.body
    const offset=pack.pos.length/3,mid=(start+end)*.5,pitch=end-start
    const normalScale=.45725/pitch
    for(let i=0;i<vertices.length;i+=7) {
      const p:V=[side*(half-vertices[i+1]*.0005),floor+vertices[i+2]*.0005,mid+pitch*vertices[i]/2048]
      const n=unit([-side*vertices[i+4],vertices[i+5],normalScale*vertices[i+3]])
      pack.vertex(p,n,blankUV,color,upholstery,this.slide,vertices[i+6]/255)
    }
    for(let i=0;i<faces.length;i+=3){
      const b=faces[i+1],c=faces[i+2]
      pack.index.push(offset+faces[i],offset+(side>0?c:b),offset+(side>0?b:c))
    }
  }
  quad(f:Finish,c:number,a:V,b:V,d:V,e:V,tex?:UV[],normals?:V[],weights=vertexWeights) {
    if(this.reversed&&f===loop)f=reverseLoop
    if(this.reversed&&f===strap)f=reverseStrap
    const pack = f===pane||f===window||f===frit ? this.data.glass : f===sticker||f===ink||f===board||f===glyph||f===glassNote ? this.data.atlas : f===monitor ? this.data.screen : this.data.body
    const i=pack.pos.length/3
    const n=normals ? normals[0] : unit(cross(minus(d,a),minus(e,b)))
    pack.vertex(a,n,tex?.[0]||blankUV,c,f,this.slide,weights[0])
    pack.vertex(b,normals?.[1]||n,tex?.[1]||blankUV,c,f,this.slide,weights[1])
    pack.vertex(d,normals?.[2]||n,tex?.[2]||blankUV,c,f,this.slide,weights[2])
    pack.vertex(e,normals?.[3]||n,tex?.[3]||blankUV,c,f,this.slide,weights[3])
    pack.index.push(i,i+1,i+2)
    if(d!==e) pack.index.push(i,i+2,i+3)
  }
  box(f:Finish,c:number,[x,y,z]:V,[w,h,d]:V) {
    const l=x-w/2,r=x+w/2,b=y-h/2,t=y+h/2,a=z-d/2,v=z+d/2
    const A:V=[l,b,a],B:V=[r,b,a],C:V=[r,t,a],D:V=[l,t,a],E:V=[l,b,v],F:V=[r,b,v],G:V=[r,t,v],H:V=[l,t,v]
    this.quad(f,c,A,D,C,B); this.quad(f,c,E,F,G,H)
    this.quad(f,c,A,E,H,D); this.quad(f,c,B,C,G,F)
    this.quad(f,c,A,B,F,E); this.quad(f,c,D,H,G,C)
  }
  /** Injection-moulded housing with rounded corners and a small rolled edge. */
  housing(f:Finish,c:number,[x,y,z]:V,[w,h,d]:V,r:number,axis:'x'|'y'|'z'='z',steps=4) {
    const [a,b,len]=axis==='z'?[w,h,d]:axis==='y'?[w,d,h]:[d,h,w]
    const at=(s:number):Surface=>axis==='z'?(u,v)=>[x+u,y+v,z+s]:axis==='y'?(u,v)=>[x+u,y+s,z+v]:(u,v)=>[x+s,y+v,z+u]
    const bevel=Math.min(r*.62,len*.285,a*.18,b*.18)
    const outline=rounded(0,0,a,b,r,steps)
    const cap=rounded(0,0,a-bevel*2,b-bevel*2,Math.max(0,r-bevel),steps)
    const side=(t:number)=>outline.map(([u,v])=>at(t)(u,v))
    this.loft(f,c,side(-len/2+bevel),side(len/2-bevel),true)
    for(const sign of sides) {
      const face=at(sign*len/2)
      this.loft(f,c,side(sign*(len/2-bevel)),cap.map(([u,v])=>face(u,v)),true)
      this.fill(f,c,face,cap)
    }
  }
  sheet(f:Finish,c:number,S:Surface,x0:number,y0:number,x1:number,y1:number,weights?:number[]) {
    this.quad(f,c,S(x0,y0),S(x1,y0),S(x1,y1),S(x0,y1),undefined,undefined,weights)
  }
  /** Top left, top right, bottom right, bottom left. Atlas is defined in texture coordinates. */
  card(f:Finish,rect:Rect,tl:V,tr:V,br:V,bl:V) {
    const [x,y,w,h]=rect
    this.quad(f,white,tl,tr,br,bl,corners.map(([u,v])=>[x+u*w,1-y-(1-v)*h] as UV))
  }
  sticker(f:Finish,rect:Rect,S:Surface,x:number,y:number,w:number,h:number) {
    this.card(f,rect,S(x-w/2,y+h/2),S(x+w/2,y+h/2),S(x+w/2,y-h/2),S(x-w/2,y-h/2))
  }
  loft(f:Finish,c:number,a:V[],b:V[],closed=false) {
    const len=a.length
    for(let i=0;i<len-(closed?0:1);i++) {
      const j=(i+1)%len
      this.quad(f,c,a[i],a[j],b[j],b[i])
    }
  }
  /** Convex panel. */
  fill(f:Finish,c:number,S:Surface,points:UV[]) {
    const p=points.map(([x,y])=>S(x,y))
    for(let i=1;i<p.length-1;i++) this.quad(f,c,p[0],p[i],p[i+1],p[i+1])
  }
  round(f:Finish,c:number,S:Surface,x:number,y:number,w:number,h:number,r:number,n=5) {
    this.fill(f,c,S,rounded(x,y,w,h,r,n))
  }
  /** Frame with independent inside/outside corner radii and limits. */
  ring(f:Finish,c:number,S:Surface,x:number,y:number,w:number,h:number,r:number,margin:number,S1:Surface=S,innerRadius=Math.max(.001,r-margin),steps=5) {
    const p=rounded(x,y,w,h,r,steps).map(([u,v])=>S(u,v))
    const q=rounded(x,y,w-2*margin,h-2*margin,innerRadius,steps).map(([u,v])=>S1(u,v))
    this.loft(f,c,p,q,true)
  }
  rod(f:Finish,c:number,a:V,b:V,r:number,n=8,r2=r,cap=true) {
    const t=unit(minus(b,a)), u=unit(cross(t,Math.abs(t[1])<.99?[0,1,0]:[1,0,0])),v=cross(t,u)
    const normal=(i:number):V=>{
      const x=Math.cos(TAU*i/n), y=Math.sin(TAU*i/n)
      return [u[0]*x+v[0]*y,u[1]*x+v[1]*y,u[2]*x+v[2]*y]
    }
    const point=(p:V,k:number,d:V):V=>[p[0]+k*d[0],p[1]+k*d[1],p[2]+k*d[2]]
    let d=normal(0),p=point(a,r,d),q=point(b,r2,d)
    for(let i=1;i<=n;i++) {
      const e=normal(i),p1=point(a,r,e),q1=point(b,r2,e)
      this.quad(f,c,p,p1,q1,q,undefined,[d,e,e,d])
      if(cap) {
        this.quad(f,c,p1,p,a,a)
        this.quad(f,c,q,q1,b,b)
      }
      p=p1;q=q1;d=e
    }
  }
  /** Sweep a tube, sharing rings and tangents across every bend. */
  tube(f:Finish,c:number,points:V[],r:number,n=6,closed=false) {
    let u:V= [0,0,0]
    const count=points.length
    const rings=points.map((p,i)=>{
      const a=points[i===0?closed?count-1:i:i-1],b=points[i===count-1?closed?0:i:i+1]
      const t=unit(minus(b,a))
      if(i===0) u = Math.abs(t[1])<.9?[0,1,0]:[1,0,0]
      const v=unit(cross(t,u))
      u=unit(cross(v,t))
      const dirs:V[]=[],pos:V[]=[]
      for(let j=0;j<n;j++) {
        const x=Math.cos(TAU*j/n),y=Math.sin(TAU*j/n)
        const d:V=[u[0]*x+v[0]*y,u[1]*x+v[1]*y,u[2]*x+v[2]*y]
        dirs.push(d)
        pos.push([p[0]+r*d[0],p[1]+r*d[1],p[2]+r*d[2]])
      }
      return {dirs,pos}
    })
    for(let i=0;i<count-(closed?0:1);i++) {
      const a=rings[i],b=rings[(i+1)%count]
      for(let j=0;j<n;j++) {
        const k=(j+1)%n
        this.quad(f,c,a.pos[j],a.pos[k],b.pos[k],b.pos[j],undefined,[a.dirs[j],a.dirs[k],b.dirs[k],b.dirs[j]])
      }
    }
  }
  /** Smooth rectangular parametric patch, useful for windscreens and shaped fasciae. */
  patch(f:Finish,c:number,S:Surface,nu:number,nv:number) {
    const grid:V[][]=[], normals:V[][]=[]
    for(let i=0;i<=nu;i++){
      grid.push([]);normals.push([])
      for(let j=0;j<=nv;j++){
        const u=i/nu,v=j/nv,h=.002
        grid[i].push(S(u,v))
        normals[i].push(unit(cross(minus(S(clamp(u+h),v),S(clamp(u-h),v)),minus(S(u,clamp(v+h)),S(u,clamp(v-h))))))
      }
    }
    for(let i=0;i<nu;i++)for(let j=0;j<nv;j++) {
      const a=grid[i],b=grid[i+1],c1=normals[i],d=normals[i+1]
      this.quad(f,c,a[j],b[j],b[j+1],a[j+1],undefined,[c1[j],d[j],d[j+1],c1[j+1]])
    }
  }
}
