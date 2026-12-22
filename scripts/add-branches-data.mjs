import fs from 'node:fs'
import path from 'node:path'

const REF_DATA = '/Users/mywellplus_release/Desktop/train_simulator/ref/drive/data'
const DATA_DIR = path.resolve('public/data')

const streets = JSON.parse(fs.readFileSync(path.join(REF_DATA, 'streets.json'), 'utf8'))
const network = JSON.parse(fs.readFileSync(path.join(REF_DATA, 'network.json'), 'utf8'))
const rail = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'rail.json'), 'utf8'))
const courses = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'courses.json'), 'utf8'))

const [g, f] = streets.axis
const mapPoint = (x, y) => [x * g + y * f, x * f - y * g]

// Exact coordinate offset from L2 main loop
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

const r2 = (n) => Math.round(n * 100) / 100

function buildBranchData(svc, span) {
  const totalLen = svc.stations.at(-1).s
  // Sample path every ~50m so it matches rail.json density
  const pathPts = []
  const step = Math.max(1, Math.round(50 / svc.ds))
  const firstIdx = Math.max(0, Math.round((0 - svc.start - svc.lead) / svc.ds))
  const lastIdx = Math.min(svc.path.length - 1, Math.round((totalLen - svc.start - svc.lead) / svc.ds))
  for (let idx = firstIdx; idx <= lastIdx; idx += step) {
    const d = Math.max(0, Math.min(totalLen, svc.start + svc.lead + idx * svc.ds))
    const [mx, my] = mapPoint(svc.path[idx][0], svc.path[idx][1])
    pathPts.push([r2(mx + OX), r2(my + OY), r2(d)])
  }
  if (pathPts.at(-1)[2] < totalLen - 1) {
    const [mx, my] = mapPoint(svc.path[lastIdx][0], svc.path[lastIdx][1])
    pathPts.push([r2(mx + OX), r2(my + OY), r2(totalLen)])
  }

  const stops = svc.stations.map((st) => {
    const idx = Math.max(0, Math.min(svc.path.length - 1, Math.round((st.s - svc.start - svc.lead) / svc.ds)))
    const [mx, my] = mapPoint(svc.path[idx][0], svc.path[idx][1])
    return {
      name: st.name,
      en: st.en,
      code: st.code || String(st.id),
      d: st.s,
      x: r2(mx + OX),
      y: r2(my + OY)
    }
  })

  // Determine underground vs surface per station
  const isOpen = (st) => st.level === '고가' || st.level === '지상'
  const railZOf = (st) => st.level === '고가' ? 8.5 : st.level === '지상' ? 1.5 : -12

  // Build zones from svc.outside intervals
  const outside = (svc.outside || []).filter(([a, b]) => b > 0 && a < totalLen)
  function buildTrack(reverse) {
    const tPath = reverse
      ? pathPts.slice().reverse().map(([x, y, d]) => [x, y, r2(totalLen - d)])
      : pathPts.map((p) => p.slice())
    const tStops = (reverse ? svc.stations.slice().reverse() : svc.stations).map((st, idx) => {
      const origIdx = reverse ? svc.stations.length - 1 - idx : idx
      const d = reverse ? totalLen - st.s : st.s
      const open = isOpen(st)
      return {
        d,
        i: origIdx,
        side: st.platform === '섬식' ? -1 : 1,
        src: origIdx,
        span,
        width: 8.5,
        level: open ? (st.level === '고가' ? 'F2' : 'F1') : (st.level || 'B2'),
        ground: 1.5,
        railZ: railZOf(st),
        elevationSource: 'model'
      }
    })

    // Build tunnel/surface zones
    const intervals = outside
      .map(([a, b]) => reverse ? [Math.max(0, totalLen - b), Math.min(totalLen, totalLen - a)] : [Math.max(0, a), Math.min(totalLen, b)])
      .sort((a, b) => a[0] - b[0])
    const zones = []
    let cursor = 0
    for (const [a, b] of intervals) {
      if (a > cursor + 10) zones.push([Math.round(cursor), 1, 75])
      zones.push([Math.round(a), 0, 75])
      cursor = b
    }
    if (cursor < totalLen - 10) zones.push([Math.round(cursor), 1, 75])
    if (!zones.length) zones.push([0, 1, 75])
    if (zones[0][0] > 0) zones.unshift([0, zones[0][1] === 0 ? 1 : 0, 75])

    const profile = tStops.map((s) => [s.d, s.railZ, Math.round(span / 2 + 10)])
    return {
      path: tPath,
      stops: tStops,
      zones,
      water: [],
      profile
    }
  }

  return {
    railEntry: { stops, path: pathPts },
    coursePair: [buildTrack(false), buildTrack(true)]
  }
}

const seongsuSvc = network.services.find((s) => s.key === 'seongsu')
const sinjeongSvc = network.services.find((s) => s.key === 'sinjeong')

const l2s = buildBranchData(seongsuSvc, 96) // 4 cars * 20m = 80m + margin
const l2j = buildBranchData(sinjeongSvc, 136) // 6 cars * 20m = 120m + margin

rail.L2S = l2s.railEntry
rail.L2J = l2j.railEntry
courses.L2S = l2s.coursePair
courses.L2J = l2j.coursePair

fs.writeFileSync(path.join(DATA_DIR, 'rail.json'), JSON.stringify(rail))
fs.writeFileSync(path.join(DATA_DIR, 'courses.json'), JSON.stringify(courses))

console.log(`Updated rail.json & courses.json:`)
console.log(`  L2 : ${rail.L2.stops.length} stops, ${rail.L2.stops.at(-1).d} m`)
console.log(`  L2S: ${rail.L2S.stops.length} stops, ${rail.L2S.stops.at(-1).d} m`)
console.log(`  L2J: ${rail.L2J.stops.length} stops, ${rail.L2J.stops.at(-1).d} m`)

// Also print branch station metadata so we can include it in station-meta.ts
const extraMeta = {}
for (const svc of [seongsuSvc, sinjeongSvc]) {
  for (const st of svc.stations) {
    const code = st.code || String(st.id)
    if (extraMeta[code] || code === '211' || code === '234') continue
    extraMeta[code] = {
      level: st.level || '지하',
      platform: st.platform || '상대식',
      side: st.side || 1,
      transfers: (st.transfer || '').split('·').filter(Boolean)
    }
  }
}
console.log('Branch station meta:', JSON.stringify(extraMeta, null, 2))
