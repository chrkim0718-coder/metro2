/** Seoul geography vector layer (Han River, tributaries, parks, arterial grid) in local metres. */
export async function unzip(file:string){
  const res=await fetch(file)
  if(!res.ok||!res.body)throw new Error('지도를 불러올 수 없습니다')
  return new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
}

const REF_LAT = 37.5642
const REF_LON = 126.9770
const EARTH_R = 6378137
const COS_LAT = Math.cos(REF_LAT * Math.PI / 180)

function toXY(lat:number, lon:number):[number,number] {
  return [
    (lon - REF_LON) * (Math.PI / 180) * EARTH_R * COS_LAT,
    -(lat - REF_LAT) * (Math.PI / 180) * EARTH_R
  ]
}

// 한강 본류 중심선 (서쪽 행주 -> 당산/합정 -> 여의도 -> 한남 -> 성수 -> 잠실철교 -> 강동)
const hanRiverCenter:[number,number][] = [
  [37.585, 126.810], [37.571, 126.855], [37.556, 126.885],
  [37.543, 126.906], // 당산-합정 당산철교 통과점
  [37.535, 126.924], [37.529, 126.939], [37.518, 126.956],
  [37.510, 126.978], [37.511, 126.996], [37.523, 127.011],
  [37.536, 127.022], [37.538, 127.036], [37.532, 127.058],
  [37.527, 127.078],
  [37.528, 127.099], // 강변-잠실나루 잠실철교 통과점
  [37.533, 127.110], [37.550, 127.125], [37.572, 127.155]
].map(([lat, lon]) => toXY(lat, lon))

// 여의도 샛강
const yeouidoChannel:[number,number][] = [
  [37.535, 126.912], [37.522, 126.916], [37.517, 126.928], [37.518, 126.942]
].map(([lat, lon]) => toXY(lat, lon))

// 지천 (중랑천, 탄천, 안양천/도림천)
const tributaries:[number,number][][] = [
  // 중랑천 (한양대-뚝섬 사이)
  [[37.620, 127.060], [37.585, 127.058], [37.552, 127.046], [37.538, 127.043]],
  // 탄천 (종합운동장-삼성 사이)
  [[37.524, 127.071], [37.508, 127.070], [37.485, 127.082], [37.450, 127.105]],
  // 안양천 / 도림천 (신대방-대림-신도림-당산)
  [[37.480, 126.925], [37.488, 126.900], [37.509, 126.885], [37.530, 126.884], [37.553, 126.883]]
].map(line => line.map(([lat, lon]) => toXY(lat, lon)))

// 주요 녹지/산지 폴리곤 (남산, 북한산/북악산, 관악산, 서울숲/어린이대공원, 올림픽공원)
const parks:[number,number][][] = [
  // 남산
  [[37.557, 126.982], [37.555, 126.998], [37.547, 126.995], [37.548, 126.979]],
  // 북악산/인왕산
  [[37.595, 126.960], [37.598, 126.985], [37.582, 126.986], [37.578, 126.960]],
  // 용산공원
  [[37.533, 126.972], [37.532, 126.986], [37.519, 126.985], [37.520, 126.970]],
  // 서울숲
  [[37.546, 127.035], [37.546, 127.044], [37.539, 127.044], [37.540, 127.034]],
  // 올림픽공원
  [[37.523, 127.115], [37.524, 127.130], [37.512, 127.131], [37.513, 127.115]],
  // 관악산
  [[37.468, 126.942], [37.468, 126.975], [37.445, 126.975], [37.445, 126.940]],
].map(poly => poly.map(([lat, lon]) => toXY(lat, lon)))

// 주요 간선도로 (강변북로, 올림픽대로, 테헤란로, 종로, 서초대로)
const roads:[number,number][][] = [
  // 종로 / 을지로 축
  [[37.569, 126.968], [37.570, 127.022], [37.565, 127.045]],
  // 테헤란로
  [[37.498, 127.025], [37.511, 127.074]],
  // 강남대로
  [[37.520, 127.020], [37.475, 127.035]],
  // 남부순환로
  [[37.485, 126.890], [37.476, 126.982], [37.490, 127.065]],
  // 양화로 / 신촌로
  [[37.545, 126.910], [37.557, 126.945], [37.563, 126.975]],
].map(line => line.map(([lat, lon]) => toXY(lat, lon)))

export type Viewport={x:number;y:number;z:number;w:number;h:number;cx:number;cy:number;ratio:number}

export class City {
  layers=new Map<number,unknown[]>()
  private enabled=true
  private redraw:()=>void
  constructor(invalidate:()=>void){this.redraw=invalidate}
  set visible(v:boolean){this.enabled=v;this.redraw()}
  get visible(){return this.enabled}

  draw(ctx:CanvasRenderingContext2D,v:Viewport,_moving:boolean){
    ctx.fillStyle='#111821'
    ctx.fillRect(0,0,v.w,v.h)
    if(!this.enabled)return

    ctx.save()
    ctx.translate(v.cx, v.cy)
    ctx.scale(v.z, v.z)
    ctx.translate(-v.x, -v.y)

    // 서울 시가지 미세 격자 (공간감)
    ctx.strokeStyle='#18222d'
    ctx.lineWidth=1/v.z
    const step=1000
    const left=Math.floor((v.x-v.cx/v.z)/step)*step
    const right=Math.ceil((v.x+(v.w-v.cx)/v.z)/step)*step
    const top=Math.floor((v.y-v.cy/v.z)/step)*step
    const bottom=Math.ceil((v.y+(v.h-v.cy)/v.z)/step)*step
    ctx.beginPath()
    for(let x=left;x<=right;x+=step){ctx.moveTo(x,top);ctx.lineTo(x,bottom)}
    for(let y=top;y<=bottom;y+=step){ctx.moveTo(left,y);ctx.lineTo(right,y)}
    ctx.stroke()

    // 녹지 / 공원
    ctx.fillStyle='#152b28'
    for(const poly of parks){
      ctx.beginPath()
      poly.forEach(([x,y],i)=>i===0?ctx.moveTo(x,y):ctx.lineTo(x,y))
      ctx.closePath()
      ctx.fill()
    }

    // 주요 간선도로
    ctx.strokeStyle='#24313f'
    ctx.lineWidth=Math.max(120, 2/v.z)
    ctx.lineCap='round'
    ctx.lineJoin='round'
    for(const road of roads){
      ctx.beginPath()
      road.forEach(([x,y],i)=>i===0?ctx.moveTo(x,y):ctx.lineTo(x,y))
      ctx.stroke()
    }

    // 지천 (중랑천, 탄천, 안양천)
    ctx.strokeStyle='#102d46'
    ctx.lineWidth=Math.max(110, 2.5/v.z)
    for(const trib of tributaries){
      ctx.beginPath()
      trib.forEach(([x,y],i)=>i===0?ctx.moveTo(x,y):ctx.lineTo(x,y))
      ctx.stroke()
    }

    // 여의도 샛강
    ctx.lineWidth=Math.max(90, 2/v.z)
    ctx.beginPath()
    yeouidoChannel.forEach(([x,y],i)=>i===0?ctx.moveTo(x,y):ctx.lineTo(x,y))
    ctx.stroke()

    // 한강 본류 (약 900m 폭)
    ctx.strokeStyle='#102d46'
    ctx.lineWidth=950
    ctx.lineCap='round'
    ctx.lineJoin='round'
    ctx.beginPath()
    hanRiverCenter.forEach(([x,y],i)=>i===0?ctx.moveTo(x,y):ctx.lineTo(x,y))
    ctx.stroke()

    ctx.restore()
  }
}
