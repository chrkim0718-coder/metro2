import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

const REF_LAT = 37.5642
const REF_LON = 126.9770
const EARTH_R = 6378137
const COS_LAT = Math.cos(REF_LAT * Math.PI / 180)

function toXZ(lat, lon) {
  return [
    Math.round((lon - REF_LON) * (Math.PI / 180) * EARTH_R * COS_LAT * 10) / 10,
    Math.round(-(lat - REF_LAT) * (Math.PI / 180) * EARTH_R * 10) / 10
  ]
}

function rng(seed) {
  let s = seed | 0
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) | 0) >>> 0) / 4294967296
}

// 서울 2호선 지상 구간 및 한강변 주요 실제 도로망 (WGS84)
const REAL_ROADS = [
  // 강변북로 (합정 -> 성수 -> 강변 -> 천호)
  [22, [[37.552, 126.902], [37.547, 126.912], [37.541, 126.930], [37.537, 127.035], [37.539, 127.048], [37.533, 127.068], [37.532, 127.095], [37.539, 127.115]]],
  // 올림픽대로 (당산 -> 여의도 -> 잠실 -> 종합운동장)
  [22, [[37.540, 126.890], [37.536, 126.903], [37.529, 126.925], [37.515, 127.072], [37.520, 127.098], [37.526, 127.115]]],
  // 아차산로 (성수 -> 건대입구 -> 구의 -> 강변)
  [16, [[37.547, 127.044], [37.544, 127.056], [37.540, 127.069], [37.537, 127.085], [37.535, 127.095]]],
  // 왕십리로 / 고산자로 (왕십리 -> 한양대 -> 뚝섬 -> 서울숲)
  [14, [[37.561, 127.035], [37.555, 127.044], [37.547, 127.047], [37.542, 127.042]]],
  // 능동로 (건대입구 -> 어린이대공원)
  [14, [[37.531, 127.065], [37.540, 127.069], [37.548, 127.074]]],
  // 잠실로 / 올림픽로 (종합운동장 -> 잠실새내 -> 잠실 -> 잠실나루)
  [18, [[37.511, 127.073], [37.512, 127.086], [37.513, 127.100], [37.521, 127.108]]],
  // 시흥대로 / 디지털로 (구로디지털단지 -> 대림)
  [16, [[37.480, 126.902], [37.485, 126.902], [37.493, 126.896], [37.503, 126.890]]],
  // 양화로 / 당산로 (영등포구청 -> 당산 -> 합정 -> 홍대입구)
  [16, [[37.525, 126.896], [37.534, 126.902], [37.550, 126.915], [37.557, 126.924]]],
].map(([w, pts]) => [w, pts.map(([lat, lon]) => toXZ(lat, lon))])

// 실제 서울 주요 녹지·공원 (WGS84 중심 + 크기 + 회전)
const REAL_PARKS = [
  // 서울숲 (뚝섬 남서측)
  [37.5435, 127.0395, 420, 380, 120],
  // 뚝섬 한강공원
  [37.5305, 127.0680, 520, 140, -180],
  // 잠실 한강공원 (잠실철교 남단 서측)
  [37.5190, 127.0900, 480, 140, -210],
  // 보라매공원 (신대방 남동측)
  [37.4925, 126.9195, 360, 320, 80],
  // 선유도공원 (당산철교 서측 한강)
  [37.5425, 126.9000, 240, 110, -450],
  // 양화 한강공원 (당산철교 남단)
  [37.5380, 126.9025, 380, 95, -520],
  // 망원 한강공원 (합정 서측)
  [37.5525, 126.8980, 420, 110, -520],
].map(([lat, lon, w, l, yaw]) => [...toXZ(lat, lon), w, l, yaw])

// 한강 본류 중심선 (건물 침범 방지용)
const HAN_RIVER = [
  [37.585, 126.810], [37.571, 126.855], [37.556, 126.885],
  [37.543, 126.906], [37.535, 126.924], [37.529, 126.939],
  [37.518, 126.956], [37.510, 126.978], [37.511, 126.996],
  [37.523, 127.011], [37.536, 127.022], [37.538, 127.036],
  [37.532, 127.058], [37.527, 127.078], [37.528, 127.099],
  [37.533, 127.110], [37.550, 127.125], [37.572, 127.155]
].map(([lat, lon]) => toXZ(lat, lon))

function distToSegment(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az
  const len2 = dx * dx + dz * dz
  if (len2 < 1e-6) return Math.hypot(px - ax, pz - az)
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / len2))
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz))
}

function nearHanRiver(x, z) {
  for (let i = 0; i < HAN_RIVER.length - 1; i++) {
    if (distToSegment(x, z, HAN_RIVER[i][0], HAN_RIVER[i][1], HAN_RIVER[i + 1][0], HAN_RIVER[i + 1][1]) < 560) return true
  }
  return false
}

function inPark(x, z) {
  return REAL_PARKS.some(([px, pz, w, l]) => Math.abs(x - px) < w * 0.52 && Math.abs(z - pz) < l * 0.52)
}

// 지구별 건물 특성 정의 (중심 WGS84, 반경m, 최소높이, 최대높이, 밀도, 아파트비율)
const DISTRICTS = [
  // 성수동 / 뚝섬 (지식산업센터·주상복합·카페거리 혼합)
  { lat: 37.547, lon: 127.052, r: 950, minH: 14, maxH: 62, count: 220, aptRatio: 0.3 },
  // 건대입구 / 구의 (상업+주거 밀집)
  { lat: 37.539, lon: 127.076, r: 1050, minH: 14, maxH: 52, count: 240, aptRatio: 0.4 },
  // 강변 / 광장동 (강변 아파트 단지 + 테크노마트 주변)
  { lat: 37.536, lon: 127.096, r: 850, minH: 22, maxH: 68, count: 160, aptRatio: 0.65 },
  // 잠실나루 / 잠실 (대단지 고층 아파트 & 오피스)
  { lat: 37.517, lon: 127.101, r: 1200, minH: 28, maxH: 95, count: 220, aptRatio: 0.7 },
  // 잠실새내 / 종합운동장 (아파트 단지)
  { lat: 37.512, lon: 127.080, r: 950, minH: 24, maxH: 72, count: 150, aptRatio: 0.75 },
  // 신대방 / 구로디지털단지 / 대림 (지식산업센터 고층 오피스군 + 주거)
  { lat: 37.487, lon: 126.903, r: 1250, minH: 18, maxH: 85, count: 280, aptRatio: 0.35 },
  // 당산 / 영등포구청 (한강변 아파트 + 오피스)
  { lat: 37.531, lon: 126.900, r: 950, minH: 20, maxH: 68, count: 190, aptRatio: 0.55 },
  // 합정 / 홍대입구 (도심 상업 + 마포 고층 주상복합)
  { lat: 37.552, lon: 126.918, r: 1000, minH: 16, maxH: 76, count: 210, aptRatio: 0.4 },
  // 여의도 금융가 (당산철교 건널 때 동측 원거리 스카이라인)
  { lat: 37.524, lon: 126.926, r: 1100, minH: 45, maxH: 175, count: 120, aptRatio: 0.2 },
  // 삼성동 / 강남 테헤란로 (잠실 방면 원거리 스카이라인)
  { lat: 37.506, lon: 127.058, r: 1200, minH: 48, maxH: 160, count: 130, aptRatio: 0.15 },
]

function run() {
  const rail = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'public/data/rail.json'), 'utf8'))
  const trackPts = rail.L2.path
  const rand = rng(202602)
  const buildings = []
  const sky = []

  // 선로 중심선과 최소 거리 체크 (선로 위 건물 방지)
  function nearTrack(x, z) {
    for (let i = 0; i < trackPts.length; i += 2) {
      if (Math.hypot(x - trackPts[i][0], z - trackPts[i][1]) < 36) return true
    }
    return false
  }

  for (const d of DISTRICTS) {
    const [cx, cz] = toXZ(d.lat, d.lon)
    for (let i = 0; i < d.count; i++) {
      const angle = rand() * Math.PI * 2
      const dist = Math.sqrt(rand()) * d.r
      const x = Math.round((cx + Math.cos(angle) * dist) * 10) / 10
      const z = Math.round((cz + Math.sin(angle) * dist) * 10) / 10
      if (nearHanRiver(x, z) || inPark(x, z) || nearTrack(x, z)) continue

      const isApt = rand() < d.aptRatio
      const w = isApt ? Math.round(14 + rand() * 14) : Math.round(14 + rand() * 26)
      const l = isApt ? Math.round(32 + rand() * 36) : Math.round(14 + rand() * 26)
      const yaw = isApt ? (rand() < 0.7 ? 0 : 1570) : Math.round((rand() * 400 - 200))
      const h = Math.round(d.minH + Math.pow(rand(), 1.3) * (d.maxH - d.minH))

      buildings.push([x, z, w, l, yaw, h])
      if (h >= 34) sky.push([x, z, w, l, yaw, h, 1.5])
    }
  }

  const outDir = path.resolve(process.cwd(), 'public/data')
  fs.writeFileSync(path.join(outDir, 'seoul-buildings.bin'), zlib.gzipSync(Buffer.from(JSON.stringify(buildings))))
  fs.writeFileSync(path.join(outDir, 'seoul-sky.bin'), zlib.gzipSync(Buffer.from(JSON.stringify(sky))))
  fs.writeFileSync(path.join(outDir, 'seoul-corridor.bin'), zlib.gzipSync(Buffer.from(JSON.stringify({ roads: REAL_ROADS, parks: REAL_PARKS }))))

  console.log(`Generated Seoul corridor data: ${buildings.length} buildings, ${sky.length} sky, ${REAL_ROADS.length} arterial roads, ${REAL_PARKS.length} parks.`)
}

run()
