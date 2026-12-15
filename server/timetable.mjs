import holidays from './data/holidays.json' with { type: 'json' }
import patterns from './data/metro-service.json' with { type: 'json' }
import timetable from './data/toei.json' with { type: 'json' }
import { metro, odptTrip, stops } from './rail.mjs'

const holidayDates = new Set(holidays)
const HOUR = 3600_000

// Tokyo does not observe DST. A 00:30 departure still uses yesterday's day type.
export function serviceClock(ms) {
  const local = new Date(ms + 9 * HOUR)
  let seconds = (ms + 9 * HOUR) % (24 * HOUR) / 1000
  if (seconds < 3 * 3600) {
    local.setUTCDate(local.getUTCDate() - 1)
    seconds += 24 * 3600
  }
  const date = local.toISOString().slice(0, 10)
  const holiday = [0, 6].includes(local.getUTCDay()) || holidayDates.has(date)
    || /-(12-3[01]|01-0[1-3])$/.test(date)
  return { date, day: holiday ? 'SaturdayHoliday' : 'Weekday', seconds }
}

// Estimate every trip from shared segment averages, including infrequent
// stopping patterns. Travel is indexed by the origin in each direction.
function offsetsFor(line, dir, anchor, indices) {
  const { travel, dwell } = patterns.timings[line][dir]
  const offsets = []
  let elapsed = 0
  for (let i = 0; i < indices.length; i++) {
    const stop = indices[i]
    if (i > 0) {
      const prev = indices[i - 1]
      const count = (stop - prev) * dir
      if (!Number.isInteger(count) || count <= 0 || !stops[line][stop]) throw Error('Invalid stopping order for ' + line)
      let run = 0
      for (let k = prev; k !== stop; k += dir) run += travel[k]
      // Skipping a stop avoids both dwell and part of the braking cycle.
      const metres = Math.abs(stops[line][stop].d - stops[line][prev].d)
      elapsed += Math.max(run - 16 * (count - 1), Math.ceil(metres / 24 + 12))
    }
    offsets.push(elapsed)
    elapsed += dwell[stop]
    offsets.push(elapsed)
  }
  const k = indices.findIndex(i => (i - anchor) * dir >= 0)
  if (k < 0 || (k === 0 && indices[k] !== anchor)) throw Error('Invalid anchor for ' + line)
  let origin = offsets[k * 2 + 1]
  if (indices[k] !== anchor) {
    const start = stops[line][indices[k - 1]].d
    const ratio = (stops[line][anchor].d - start) / (stops[line][indices[k]].d - start)
    const a = offsets[k * 2 - 1]
    origin = Math.round(a + ratio * (offsets[k * 2] - a))
  }
  return offsets.map(t => t - origin)
}

// Spread departures across each hour using historical counts. Running
// times and train numbers are synthetic and stable across refreshes.
function dispatch(line, groups, day) {
  const trips = []
  for (const { dir, first, last, anchor, patterns } of groups) {
    const templates = patterns.map(p => ({ ...p, offsets: offsetsFor(line, dir, anchor, p.indices) }))
    for (let i = 0; i < 22; i++) {
      const hour = (i + 4) * 3600
      const begin = Math.max(hour, first)
      const end = Math.min(hour + 3600, last)
      const order = []
      for (const pattern of templates) {
        const n = pattern.hours[i]
        for (let j = 0; j < n; j++) order.push({ pattern, rank: (j + 0.5) / n })
      }
      order.sort((a, b) => a.rank - b.rank)
      for (const [slot, { pattern }] of order.entries()) {
        const t = Math.round(begin + (end - begin) * (slot + (dir > 0 ? 0.37 : 0.63)) / order.length)
        const { indices, offsets, type } = pattern
        trips.push({
          indices, type, times: offsets.map(s => t + s),
          destination: stops[line][indices.at(-1)].name,
        })
      }
    }
  }
  applyPublishedFrequencies(trips, line, day === 'Weekday')
  trips.sort((a, b) => a.times[0] - b.times[0])
  const starts = new Map()
  for (const trip of trips) {
    // A frequency at a central station can otherwise synthesize departures
    // well before opening on early services running only part of the line.
    const start = trip.indices[0]
    const key = start + ':' + Math.sign(trip.indices.at(-1) - start)
    const first = line === 'T' && start === 13 ? 4 * 3600 + 58 * 60 : 5 * 3600
    const earliest = Math.max(first, (starts.get(key) ?? 0) + 75)
    if (trip.times[1] < earliest) {
      const shift = earliest - trip.times[1]
      trip.times = trip.times.map(time => time + shift)
    }
    starts.set(key, trip.times[1])
  }
  trips.forEach((trip, i) => { trip.number = 'P' + String(i + 1).padStart(3, '0') })
  return trips
}

// Departures per hour at the reference stations in Tokyo Metro's March
// and September 2026 revisions. These are counts, not an exact timetable.
function applyPublishedFrequencies(trips, line, weekday) {
  function hourly(station, dir, start, counts, shortCounts) {
    function departure(t) {
      const k = t.indices.indexOf(station)
      return k < 0 || Math.sign(t.indices.at(-1) - station) !== dir ? -1 : t.times[2 * k + 1]
    }
    for (const [offset, count] of counts.entries()) {
      const hour = start + offset
      const selected = trips.filter(t => Math.floor(departure(t) / 3600) === hour)
      if (!selected.length) continue
      selected.sort((a, b) => departure(a) - departure(b))
      for (const t of selected) trips.splice(trips.indexOf(t), 1)
      const shorts = selected.filter(t => !t.indices.includes(0))
      const whole = selected.filter(t => t.indices.includes(0))
      const target = shortCounts?.[offset]
      for (let i = 0; i < count; i++) {
        let pool = selected
        if (target != null && shorts.length && whole.length) {
          pool = Math.floor((i + 1) * target / count) > Math.floor(i * target / count) ? shorts : whole
        }
        const template = pool[Math.floor(i * pool.length / count)]
        const time = Math.round((hour + (i + (dir > 0 ? 0.37 : 0.63)) / count) * 3600)
        const shift = time - departure(template)
        trips.push({ ...template, times: template.times.map(t => t + shift) })
      }
    }
  }
  if (line === 'G') {
    for (const dir of [-1, 1]) {
      const station = dir > 0 ? 4 : 5 // Akasaka-mitsuke, Tameike-sanno
      hourly(station, dir, 10, Array(weekday ? 6 : 10).fill(20))
      if (weekday) {
        hourly(station, dir, 8, [dir > 0 ? 28 : 27])
        hourly(station, dir, 17, [26, 27])
      } else hourly(station, dir, 20, dir > 0 ? [17, 14] : [16, 13])
    }
  }
  if (line === 'M') {
    const counts = Array(weekday ? 4 : 9).fill(15)
    hourly(5, 1, weekday ? 11 : 10, counts, weekday ? [4, 4, 4, 5] : counts.map(() => 4))
    hourly(24, -1, weekday ? 11 : 10, counts, weekday ? [4, 4, 4, 5] : [3, ...Array(8).fill(4)])
  }
  if (line === 'T' && weekday) hourly(11, 1, 16, [13, 17, 20]) // Monzen-nakacho
  if (line === 'C') {
    if (weekday) hourly(0, 1, 7, [16, 21, 18]) // Yoyogi-uehara
    else hourly(19, -1, 7, [6, 6], [3, 4]) // Kita-ayase, including the shuttle
  }
}

export function indexTrips(trips, basis) {
  return { trips, basis, byNumber: new Map(trips.map(trip => [trip.number, trip])) }
}

const offline = {}
for (const day of ['Weekday', 'SaturdayHoliday']) {
  const lines = {}
  for (const [line, trips] of Object.entries(timetable[day])) lines[line] = indexTrips(trips, 'timetable')
  for (const [line, groups] of Object.entries(patterns[day])) lines[line] = indexTrips(dispatch(line, groups, day), 'pattern')
  offline[day] = lines
}
export function localSchedule(day) { return offline[day] }

// Compute a position between *adjacent* stations, even for express trains.
// stopIndices retains the actual stopping pattern for the next-stop HUD.
export function tripPosition(line, trip, seconds) {
  const { times, indices } = trip
  if (seconds < times[0] || seconds >= times.at(-1)) return null
  const dir = Math.sign(indices.at(-1) - indices[0])
  for (let i = 0; i < indices.length; i++) {
    const start = indices[i]
    if (seconds < times[2 * i + 1]) return { from: start, to: null, dir, progress: 0, segmentSeconds: 0 }
    const departure = times[2 * i + 1]
    const arrival = times[2 * i + 2]
    if (seconds >= arrival) continue
    const list = stops[line]
    const end = indices[i + 1]
    const distance = list[end].d - list[start].d
    const metres = list[start].d + distance * (seconds - departure) / (arrival - departure)
    let from = start
    while (from + dir !== end && (metres - list[from + dir].d) * dir >= 0) from += dir
    const to = from + dir
    const segment = list[to].d - list[from].d
    return { from, to, dir, progress: (metres - list[from].d) / segment,
      segmentSeconds: (arrival - departure) * segment / distance }
  }
  return null
}

export function estimateLine(line, schedule, seconds, now) {
  const estimates = []
  for (const trip of schedule.trips) {
    const position = tripPosition(line, trip, seconds)
    if (!position) continue
    estimates.push({
      id: schedule.basis + '-' + line + '-' + trip.number,
      line, ...position, basis: schedule.basis, updatedAt: now, delay: null,
      type: trip.type, number: trip.number, destination: trip.destination,
      destinationIndex: trip.indices.at(-1), stopIndices: trip.indices,
    })
  }
  return estimates
}

// A registered ODPT consumer may use the current Metro timetable. Never
// persist or expose the key, URLs with credentials or full timetable records.
// An explicit server-side caller may supply this option. The public Worker
// is keyless. Cache parsed trips only, never a Promise from another invocation.
export function registeredSchedule(key, request) {
  let fetched = 0
  let currentDay
  let overrides = {}
  async function load(day) {
    const lines = {}
    for (const [line, name] of Object.entries({ ...metro, Mb: 'MarunouchiBranch' })) {
      const url = new URL('https://api.odpt.org/api/v4/odpt:TrainTimetable')
      url.searchParams.set('odpt:railway', 'odpt.Railway:TokyoMetro.' + name)
      url.searchParams.set('odpt:calendar', 'odpt.Calendar:' + day)
      url.searchParams.set('acl:consumerKey', key)
      try {
        const rows = await request(url, 22_000_000)
        if (!Array.isArray(rows) || rows.length < 10 || rows.length >= 1000) continue
        for (const code of line === 'M' ? ['M', 'Mb'] : [line]) {
          const mapped = rows.map(row => odptTrip(code, row)).filter(Boolean)
          const byNumber = new Map(lines[code]?.byNumber ?? [])
          for (const trip of mapped) byNumber.set(trip.number, trip)
          const trips = [...byNumber.values()]
          const directions = new Set(trips.map(t => Math.sign(t.indices.at(-1) - t.indices[0])))
          if (trips.length < 10 || directions.size !== 2) continue
          lines[code] = indexTrips(trips, 'timetable')
        }
      } catch (error) {
        if ([401, 403, 429].includes(error?.status)) break
      }
    }
    if (day === currentDay) overrides = lines
  }
  return async function schedule(day, now) {
    if (!key) return offline[day]
    if (day !== currentDay || now - fetched >= 12 * HOUR) {
      if (day !== currentDay) overrides = {}
      currentDay = day
      fetched = now
      await load(day)
    }
    return { ...offline[day], ...overrides }
  }
}
