import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

const REF_DATA = '/Users/mywellplus_release/Desktop/train_simulator/ref/drive/data'
const OUT_DIR = path.resolve('public/data')
const META_OUT = path.resolve('src/station-meta.ts')

const streets = JSON.parse(fs.readFileSync(path.join(REF_DATA, 'streets.json'), 'utf8'))
const network = JSON.parse(fs.readFileSync(path.join(REF_DATA, 'network.json'), 'utf8'))
const rail = JSON.parse(fs.readFileSync(path.join(OUT_DIR, 'rail.json'), 'utf8'))

const [g, f] = streets.axis
const mapPoint = (x, y) => [x * g + y * f, x * f - y * g]

// Compute exact translation offset from ref map coordinates to seoul-line2 coordinates
const innerSvc = network.services[0]
const refById = new Map()
for (const st of innerSvc.stations) {
  const idx = Math.round((st.s - innerSvc.start - innerSvc.lead) / innerSvc.ds)
  const pt = innerSvc.path[Math.max(0, Math.min(innerSvc.path.length - 1, idx))]
  refById.set(st.id, mapPoint(pt[0], pt[1]))
}

let sumDx = 0, sumDy = 0, matched = 0
for (const st of rail.L2.stops) {
  const ref = refById.get(Number(st.code))
  if (!ref) continue
  sumDx += st.x - ref[0]
  sumDy += st.y - ref[1]
  matched++
}
const OX = sumDx / matched
const OY = sumDy / matched
console.log(`Coordinate offset from ${matched} stations: dx=${OX.toFixed(2)}, dy=${OY.toFixed(2)}`)

const r = (n) => Math.round(n)
const r1 = (n) => Math.round(n * 10) / 10

function shiftFlatPairs(arr, roundFn = r) {
  const out = new Array(arr.length)
  for (let i = 0; i < arr.length; i += 2) {
    out[i] = roundFn(arr[i] + OX)
    out[i + 1] = roundFn(arr[i + 1] + OY)
  }
  return out
}

// Transform layers (5 road/rail hierarchy levels)
const layers = streets.layers.map((layer) => layer.map((poly) => shiftFlatPairs(poly, r)))

// Transform water & park polygons (array of polygon groups -> flat pairs)
const water = streets.water.map((grp) => grp.map((poly) => shiftFlatPairs(poly, r)))
const park = streets.park.map((grp) => grp.map((poly) => shiftFlatPairs(poly, r)))

// Transform local street tiles: [tileX, tileY, rawPolys]
const tiles = streets.tiles.map(([tx, ty, raw]) => [
  r(tx + OX),
  r(ty + OY),
  raw.map((poly) => shiftFlatPairs(poly, r))
])

// Transform places: [kind, x, y, label, heading?]
const places = streets.places.map((p) => {
  const out = [p[0], r(p[1] + OX), r(p[2] + OY), p[3]]
  if (p.length > 4 && p[4] !== 0) out.push(Math.round(p[4] * 1000) / 1000)
  return out
})

// Transform bounds: [x0, y0, x1, y1]
const bounds = [
  r(streets.bounds[0] + OX),
  r(streets.bounds[1] + OY),
  r(streets.bounds[2] + OX),
  r(streets.bounds[3] + OY)
]

// Transform detail: building outline tiles ([ox, oy, deltaPoints]), gates ([id, x, y, ref]), shore
const detailTiles = streets.detail.tiles.map(([tx, ty, pts]) => [
  r(tx + OX),
  r(ty + OY),
  pts // delta-encoded relative to tile origin (tx, ty)
])

const gates = streets.detail.gates.map(([id, gx, gy, ref]) => [
  id,
  r1(gx + OX),
  r1(gy + OY),
  ref
])

const shore = streets.detail.shore ? {
  decks: streets.detail.shore.decks.map((p) => shiftFlatPairs(p, r1)),
  cycle: streets.detail.shore.cycle.map((p) => shiftFlatPairs(p, r1)),
  link: streets.detail.shore.link.map((p) => shiftFlatPairs(p, r1)),
  platforms: streets.detail.shore.platforms.map(([id, p]) => [id, shiftFlatPairs(p, r1)])
} : null

// Extract branch alignments (Seongsu branch & Sinjeong branch) for reference rendering on the route map
function extractBranch(svc, id, name, en) {
  const pathPts = []
  for (let i = 0; i < svc.path.length; i += 4) {
    const [mx, my] = mapPoint(svc.path[i][0], svc.path[i][1])
    pathPts.push(r1(mx + OX), r1(my + OY))
  }
  const last = svc.path.at(-1)
  if (last) {
    const [mx, my] = mapPoint(last[0], last[1])
    pathPts.push(r1(mx + OX), r1(my + OY))
  }
  const stops = svc.stations.map((st) => {
    const idx = Math.round((st.s - svc.start - svc.lead) / svc.ds)
    const pt = svc.path[Math.max(0, Math.min(svc.path.length - 1, idx))]
    const [mx, my] = mapPoint(pt[0], pt[1])
    return {
      code: st.code || String(st.id),
      name: st.name,
      en: st.en,
      x: r1(mx + OX),
      y: r1(my + OY),
      transfer: (st.transfer || '').split('·').filter(Boolean)
    }
  })
  return { id, name, en, path: pathPts, stops }
}

const seongsuSvc = network.services.find((s) => s.key === 'seongsu')
const sinjeongSvc = network.services.find((s) => s.key === 'sinjeong')
const branches = [
  seongsuSvc ? extractBranch(seongsuSvc, 'seongsu', '성수지선', 'Seongsu Branch') : null,
  sinjeongSvc ? extractBranch(sinjeongSvc, 'sinjeong', '신정지선', 'Sinjeong Branch') : null
].filter(Boolean)

// Bridge span labels (잠실철교, 당산철교)
const bridges = []
for (const gate of innerSvc.bridges || []) {
  const midS = (gate.hi + gate.lo) * 0.5 + innerSvc.lead
  const idx = Math.round((midS - innerSvc.start - innerSvc.lead) / innerSvc.ds)
  const pt = innerSvc.path[Math.max(0, Math.min(innerSvc.path.length - 1, idx))]
  const [mx, my] = mapPoint(pt[0], pt[1])
  bridges.push(['span', r(mx + OX), r(my + OY), gate.name])
}

const atlas = {
  bounds,
  layers,
  water,
  park,
  tiles,
  places: [...bridges, ...places],
  branches,
  detail: {
    size: streets.detail.size,
    tiles: detailTiles,
    gates,
    shore
  }
}

const rawJson = JSON.stringify(atlas)
const gz = zlib.gzipSync(rawJson, { level: 9 })
fs.writeFileSync(path.join(OUT_DIR, 'seoul-streets.bin'), gz)
console.log(`Wrote public/data/seoul-streets.bin: ${(rawJson.length / 1024).toFixed(0)} KB raw -> ${(gz.length / 1024).toFixed(0)} KB gzip`)

// Generate src/station-meta.ts with transfer lines, platform type, level, door side
const metaEntries = {}
for (const st of innerSvc.stations) {
  const code = String(st.code || st.id)
  if (metaEntries[code]) continue
  const rawTransfer = st.transfer || ({ 216: '8', 218: '9' }[st.id] || '')
  const transfers = rawTransfer.split('·').filter(Boolean)
  metaEntries[code] = {
    level: st.level || '지하',
    platform: st.platform || '상대식',
    side: st.side || 1,
    transfers
  }
}

const tsSource = `/**
 * Seoul Line 2 station metadata extracted from reference network dataset.
 * Includes transfer lines, station structure (underground/elevated/surface),
 * platform layout (island/side/mixed), and official transfer line colors.
 */
export type StationMeta = {
  level: string
  platform: string
  side: 1 | -1
  transfers: string[]
}

export const TRANSFER_COLORS: Record<string, string> = {
  '1': '#0052A4',
  '3': '#EF7C1C',
  '4': '#00A5DE',
  '5': '#996CAC',
  '6': '#CD7C2F',
  '7': '#747F00',
  '8': '#E6186C',
  '9': '#BDB092',
  '성수지선': '#00A84D',
  '신정지선': '#00A84D',
  '신림': '#6789CA',
  '수인분당': '#F5A200',
  '신분당': '#D4003B',
  '경의중앙': '#77C4A3',
  '공항': '#0090D2',
  '우이신설': '#B0CE18',
  'GTX-A': '#9A6292'
}

export function transferLabel(code: string, en = false): string {
  if (/^\\d+$/.test(code)) return en ? \`Line \${code}\` : \`\${code}호선\`
  if (en) {
    const map: Record<string, string> = {
      '성수지선': 'Seongsu Br.',
      '신정지선': 'Sinjeong Br.',
      '신림': 'Sillim',
      '수인분당': 'Suin-Bundang',
      '신분당': 'Shinbundang',
      '경의중앙': 'Gyeongui-Jungang',
      '공항': 'AREX',
      '우이신설': 'Ui-Sinseol'
    }
    return map[code] ?? code
  }
  if (code === '공항') return '공항철도'
  return code.endsWith('선') ? code : code + '선'
}

export function transferShort(code: string): string {
  if (/^\\d+$/.test(code)) return code
  const map: Record<string, string> = {
    '성수지선': '성수',
    '신정지선': '신정',
    '신림': '신림',
    '수인분당': '수인',
    '신분당': '신분',
    '경의중앙': '경의',
    '공항': '공항',
    '우이신설': '우이'
  }
  return map[code] ?? code
}

export function levelLabel(level: string, en = false): string {
  if (/^B\\d+$/i.test(level)) return en ? \`Underground \${level.toUpperCase()}\` : \`지하 \${level.toUpperCase()}\`
  if (!en) return level
  return level === '지하' ? 'Underground' : level === '고가' ? 'Elevated' : level === '지상' ? 'Surface' : level
}

export function platformLabel(platform: string, en = false): string {
  if (!en) return platform
  return platform === '섬식' ? 'Island' : platform === '복합식' ? 'Mixed' : platform === '상대식' ? 'Side' : platform
}

export const STATION_META: Record<string, StationMeta> = ${JSON.stringify(metaEntries, null, 2)}

export function getStationMeta(code: string): StationMeta | undefined {
  return STATION_META[code]
}

const LEAD_CONSONANTS = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'
export function koreanInitials(text: string): string {
  return text.replace(/[가-힣]/g, (ch) => LEAD_CONSONANTS[Math.floor((ch.charCodeAt(0) - 0xac00) / 588)])
}
`

fs.writeFileSync(META_OUT, tsSource, 'utf8')
console.log(`Wrote src/station-meta.ts with ${Object.keys(metaEntries).length} stations`)
