import fs from 'node:fs'
import path from 'node:path'

// 서울 중심 기준점 (서울시청 부근 WGS84)
const REF_LAT = 37.5642
const REF_LON = 126.9770
const EARTH_R = 6378137
const COS_LAT = Math.cos(REF_LAT * Math.PI / 180)

function toLocal(lat, lon) {
  const x = (lon - REF_LON) * (Math.PI / 180) * EARTH_R * COS_LAT
  // 2D 맵은 남쪽 +Y, 3D 코스는 북쪽 -Z (즉 z = y)
  const y = -(lat - REF_LAT) * (Math.PI / 180) * EARTH_R
  return [Math.round(x * 100) / 100, Math.round(y * 100) / 100]
}

// 서울 지하철 2호선 본선 43개 역 (시청 201 ~ 충정로 243) + 순환 종점 시청(201)
// 역간 거리(m)는 서울교통공사 공식 영업거리 기준 (총 48.1 km)
// ground: 0 (지하), 1 (지상 고가)
// side: 1 (진행방향 우측 승강장 - 대부분 상대식), -1 (좌측 승강장 - 섬식 등)
const RAW_STATIONS = [
  { code: '201', name: '시청', en: 'City Hall', lat: 37.563590, lon: 126.975407, leg: 0, elevated: 0, side: -1 },
  { code: '202', name: '을지로입구', en: 'Euljiro 1(il)-ga', lat: 37.565998, lon: 126.982569, leg: 700, elevated: 0, side: 1 },
  { code: '203', name: '을지로3가', en: 'Euljiro 3(sam)-ga', lat: 37.566292, lon: 126.991773, leg: 800, elevated: 0, side: 1 },
  { code: '204', name: '을지로4가', en: 'Euljiro 4(sa)-ga', lat: 37.566611, lon: 126.998122, leg: 600, elevated: 0, side: 1 },
  { code: '205', name: '동대문역사문화공원', en: 'Dongdaemun History & Culture Park', lat: 37.565597, lon: 127.009113, leg: 1000, elevated: 0, side: 1 },
  { code: '206', name: '신당', en: 'Sindang', lat: 37.565681, lon: 127.019488, leg: 900, elevated: 0, side: 1 },
  { code: '207', name: '상왕십리', en: 'Sangwangsimni', lat: 37.564504, lon: 127.028872, leg: 900, elevated: 0, side: 1 },
  { code: '208', name: '왕십리', en: 'Wangsimni', lat: 37.561159, lon: 127.035505, leg: 800, elevated: 0, side: 1 },
  { code: '209', name: '한양대', en: 'Hanyang Univ.', lat: 37.556580, lon: 127.043504, leg: 1000, elevated: 1, side: 1 },
  { code: '210', name: '뚝섬', en: 'Ttukseom', lat: 37.547180, lon: 127.047413, leg: 1100, elevated: 1, side: 1 },
  { code: '211', name: '성수', en: 'Seongsu', lat: 37.544628, lon: 127.055983, leg: 800, elevated: 1, side: 1 },
  { code: '212', name: '건대입구', en: 'Konkuk Univ.', lat: 37.540408, lon: 127.069231, leg: 1500, elevated: 1, side: 1 },
  { code: '213', name: '구의', en: 'Guui', lat: 37.536857, lon: 127.085024, leg: 1600, elevated: 1, side: 1 },
  { code: '214', name: '강변', en: 'Gangbyeon', lat: 37.535161, lon: 127.094684, leg: 900, elevated: 1, side: 1 },
  { code: '215', name: '잠실나루', en: 'Jamsillaru', lat: 37.520688, lon: 127.103836, leg: 1800, elevated: 1, side: 1 },
  { code: '216', name: '잠실', en: 'Jamsil', lat: 37.513305, lon: 127.100129, leg: 1000, elevated: 0, side: 1 },
  { code: '217', name: '잠실새내', en: 'Jamsilsaenae', lat: 37.511400, lon: 127.086100, leg: 700, elevated: 0, side: 1 },
  { code: '218', name: '종합운동장', en: 'Sports Complex', lat: 37.511008, lon: 127.073641, leg: 1200, elevated: 0, side: 1 },
  { code: '219', name: '삼성', en: 'Samseong', lat: 37.508827, lon: 127.063203, leg: 1000, elevated: 0, side: -1 },
  { code: '220', name: '선릉', en: 'Seolleung', lat: 37.504257, lon: 127.048174, leg: 700, elevated: 0, side: 1 },
  { code: '221', name: '역삼', en: 'Yeoksam', lat: 37.500658, lon: 127.036430, leg: 1200, elevated: 0, side: 1 },
  { code: '222', name: '강남', en: 'Gangnam', lat: 37.497958, lon: 127.027539, leg: 700, elevated: 0, side: 1 },
  { code: '223', name: '교대', en: "Seoul Nat'l Univ. of Education", lat: 37.493957, lon: 127.014631, leg: 1100, elevated: 0, side: 1 },
  { code: '224', name: '서초', en: 'Seocho', lat: 37.491910, lon: 127.007945, leg: 700, elevated: 0, side: 1 },
  { code: '225', name: '방배', en: 'Bangbae', lat: 37.481469, lon: 126.997627, leg: 1700, elevated: 0, side: 1 },
  { code: '226', name: '사당', en: 'Sadang', lat: 37.476536, lon: 126.981631, leg: 1500, elevated: 0, side: 1 },
  { code: '227', name: '낙성대', en: 'Nakseongdae', lat: 37.476929, lon: 126.963777, leg: 1700, elevated: 0, side: 1 },
  { code: '228', name: '서울대입구', en: "Seoul Nat'l Univ.", lat: 37.481232, lon: 126.952716, leg: 1000, elevated: 0, side: -1 },
  { code: '229', name: '봉천', en: 'Bongcheon', lat: 37.482419, lon: 126.941893, leg: 1100, elevated: 0, side: -1 },
  { code: '230', name: '신림', en: 'Sillim', lat: 37.484215, lon: 126.929585, leg: 1000, elevated: 0, side: -1 },
  { code: '231', name: '신대방', en: 'Sindaebang', lat: 37.487525, lon: 126.913264, leg: 1800, elevated: 1, side: 1 },
  { code: '232', name: '구로디지털단지', en: 'Guro Digital Complex', lat: 37.485014, lon: 126.902633, leg: 1100, elevated: 1, side: 1 },
  { code: '233', name: '대림', en: 'Daerim', lat: 37.492425, lon: 126.895287, leg: 1300, elevated: 1, side: 1 },
  { code: '234', name: '신도림', en: 'Sindorim', lat: 37.508961, lon: 126.891084, leg: 1800, elevated: 0, side: -1 },
  { code: '235', name: '문래', en: 'Mullae', lat: 37.517992, lon: 126.894784, leg: 1200, elevated: 0, side: 1 },
  { code: '236', name: '영등포구청', en: 'Yeongdeungpo-gu Office', lat: 37.525765, lon: 126.896587, leg: 800, elevated: 0, side: 1 },
  { code: '237', name: '당산', en: 'Dangsan', lat: 37.533879, lon: 126.901996, leg: 1400, elevated: 1, side: 1 },
  { code: '238', name: '합정', en: 'Hapjeong', lat: 37.550025, lon: 126.914629, leg: 2000, elevated: 0, side: 1 },
  { code: '239', name: '홍대입구', en: 'Hongik Univ.', lat: 37.556748, lon: 126.923616, leg: 1100, elevated: 0, side: -1 },
  { code: '240', name: '신촌', en: 'Sinchon', lat: 37.555147, lon: 126.936889, leg: 1300, elevated: 0, side: 1 },
  { code: '241', name: '이대', en: 'Ewha Womans Univ.', lat: 37.556725, lon: 126.945908, leg: 800, elevated: 0, side: -1 },
  { code: '242', name: '아현', en: 'Ahyeon', lat: 37.557410, lon: 126.956054, leg: 900, elevated: 0, side: 1 },
  { code: '243', name: '충정로', en: 'Chungjeongno', lat: 37.559740, lon: 126.964522, leg: 800, elevated: 0, side: -1 },
  { code: '201', name: '시청', en: 'City Hall', lat: 37.563590, lon: 126.975407, leg: 1100, elevated: 0, side: -1 }
]

// 1. 누적 거리 d 및 로컬 좌표 계산
let cumD = 0
const stops = RAW_STATIONS.map((s, idx) => {
  cumD += s.leg
  const [x, y] = toLocal(s.lat, s.lon)
  return {
    name: s.name,
    en: s.en,
    code: s.code,
    d: cumD,
    x,
    y,
    elevated: s.elevated,
    side: s.side,
    index: idx
  }
})

// Catmull-Rom 스플라인으로 역과 역 사이를 부드럽게 보간
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t
  const t3 = t2 * t
  return 0.5 * (
    (2 * p1) +
    (-p0 + p2) * t +
    (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
    (-p0 + 3 * p1 - 3 * p2 + p3) * t3
  )
}

function buildPath(pts) {
  const result = []
  const n = pts.length
  const steps = 12
  for (let i = 0; i < n - 1; i++) {
    // 순환선이므로 끝점에서도 인접 역을 wrap하여 연속 접선 유지
    const p0 = pts[i === 0 ? n - 2 : i - 1]
    const p1 = pts[i]
    const p2 = pts[i + 1]
    const p3 = pts[i + 1 === n - 1 ? 1 : i + 2]

    // 역 정차 구간(양끝 120m)은 직선에 가깝게, 중간은 스플라인
    for (let k = 0; k < steps; k++) {
      const t = k / steps
      const x = catmullRom(p0.x, p1.x, p2.x, p3.x, t)
      const y = catmullRom(p0.y, p1.y, p2.y, p3.y, t)
      const d = p1.d + (p2.d - p1.d) * t
      result.push([Math.round(x * 100) / 100, Math.round(y * 100) / 100, Math.round(d * 100) / 100])
    }
  }
  const last = pts[n - 1]
  result.push([last.x, last.y, last.d])
  return result
}

const totalLength = stops[stops.length - 1].d // 48100m
const forwardPath = buildPath(stops)

// rail.json 데이터
const railJson = {
  L2: {
    stops: stops.map(({ name, en, code, d, x, y }) => ({ name, en, code, d, x, y })),
    path: forwardPath
  }
}

// 지상/지하 구간 경계 (내선순환 기준 m)
// 1) 왕십리(5700) ~ 한양대(6700) -> 6250m 지점에서 지상으로 진출
//    잠실나루(14400) ~ 잠실(15400) -> 14850m 지점에서 지하로 진입
// 2) 신림(30700) ~ 신대방(32500) -> 31300m 지점에서 지상으로 진출
//    대림(34900) ~ 신도림(36700) -> 35500m 지점에서 지하로 진입
// 3) 영등포구청(38700) ~ 당산(40100) -> 39450m 지점에서 지상으로 진출
//    당산(40100) ~ 합정(42100) -> 41550m 지점에서 지하로 진입
const SURFACE_SPANS = [
  [6250, 14850],
  [31300, 35500],
  [39450, 41550]
]

// 한강 철교 구간 (내선순환 기준 m)
// 잠실철교: 강변(12600) ~ 잠실나루(14400) 사이 약 12850 ~ 13950 (1100m)
// 당산철교: 당산(40100) ~ 합정(42100) 사이 약 40250 ~ 41450 (1200m)
const WATER_SPANS = [
  [12850, 13950],
  [40250, 41450]
]

function isElevatedAt(d) {
  return SURFACE_SPANS.some(([a, b]) => d >= a && d <= b)
}

function isBridgeAt(d) {
  return WATER_SPANS.some(([a, b]) => d >= a && d <= b)
}

function elevationAt(d) {
  if (isBridgeAt(d)) return 15.5
  if (isElevatedAt(d)) return 10.5
  return -14.5
}

function buildTrack(dir) {
  // dir === 1: 내선순환 (0 -> totalLength)
  // dir === -1: 외선순환 (totalLength -> 0, d는 0부터 totalLength까지 증가하도록 변환)
  const trackStops = (dir === 1 ? stops : stops.slice().reverse()).map((s) => {
    const d = dir === 1 ? s.d : totalLength - s.d
    const elevated = s.elevated === 1
    return {
      d,
      i: s.index,
      // 서울 2호선은 전 구간 우측통행이므로 내선/외선 모두 상대식은 우측(1), 섬식은 좌측(-1) 승강장
      side: s.side,
      src: s.index,
      span: 210,
      width: 9.0,
      level: elevated ? '2' : 'B2',
      ground: 1.5,
      railZ: elevated ? 9.5 : -12.0,
      elevationSource: 'model'
    }
  })

  const pathPts = dir === 1
    ? forwardPath
    : forwardPath.slice().reverse().map(([x, y, d]) => [x, y, Math.round((totalLength - d) * 100) / 100])

  // zones: [distance, tunnel (0|1), kmh]
  const surfaceDir = (dir === 1 ? SURFACE_SPANS : SURFACE_SPANS.slice().reverse().map(([a, b]) => [totalLength - b, totalLength - a]))
  const zones = []
  let cursor = 0
  for (const [a, b] of surfaceDir) {
    if (a > cursor) zones.push([cursor, 1, 80])
    zones.push([a, 0, 80])
    cursor = b
  }
  if (cursor < totalLength) zones.push([cursor, 1, 80])

  // water spans
  const water = (dir === 1 ? WATER_SPANS : WATER_SPANS.slice().reverse().map(([a, b]) => [totalLength - b, totalLength - a]))

  // profile: [d, altitude, half]
  // 각 역 정차점(half: 110)과 터널/교량 전이점을 포함, 단조 증가 및 충분한 간격 보장
  const rawProfile = []
  for (const st of trackStops) {
    const d = st.d
    const alt = st.railZ
    rawProfile.push([d, alt, 110])
  }
  // 교량 전이점 추가 (역과 180m 이상 떨어진 경우에만)
  for (const [wa, wb] of water) {
    const mid = Math.round((wa + wb) / 2)
    if (trackStops.every(s => Math.abs(s.d - mid) > 220)) {
      rawProfile.push([mid, 14.5, 100])
    }
  }
  rawProfile.sort((a, b) => a[0] - b[0])

  // 인접 프로파일 간 거리가 r + s + 30 이상 되도록 half 값 보정
  const profile = rawProfile.map(([d, alt, half]) => [d, alt, half])
  for (let i = 0; i < profile.length - 1; i++) {
    const gap = profile[i + 1][0] - profile[i][0]
    const maxSum = Math.max(0, gap - 40)
    if (profile[i][2] + profile[i + 1][2] > maxSum) {
      const ratio = maxSum / (profile[i][2] + profile[i + 1][2])
      profile[i][2] = Math.floor(profile[i][2] * ratio)
      profile[i + 1][2] = Math.floor(profile[i + 1][2] * ratio)
    }
  }

  return {
    path: pathPts,
    stops: trackStops,
    zones,
    water,
    profile
  }
}

const coursesJson = {
  L2: [buildTrack(1), buildTrack(-1)]
}

const outDir = path.resolve(process.cwd(), 'public/data')
fs.writeFileSync(path.join(outDir, 'rail.json'), JSON.stringify(railJson))
fs.writeFileSync(path.join(outDir, 'courses.json'), JSON.stringify(coursesJson))
console.log(`Generated Seoul Line 2 data: ${stops.length} stops, ${totalLength}m total length.`)
