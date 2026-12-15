import { destinationName, directions, lineExit, stationIndex, stops, tail, toei, toeiLine, typeName } from './rail.mjs'
import { estimateLine, registeredSchedule, serviceClock } from './timetable.mjs'
import { fresh, lineStatuses, makeSources, requestJSON } from './feeds.mjs'

const clamp = (n, min, max) => Math.max(min, Math.min(max, n))

// Tochomae has the same ODPT ID on both visits. The adjacent station is
// unambiguous. At a standstill use the last observation, then the timetable.
function tochomaeIndex(to, previous, trip, at, dir) {
  if (to != null) return to === 1 ? 0 : 28
  if (previous) return previous.from <= 1 ? 0 : 28
  if (trip) {
    const call = index => trip.times[trip.indices.indexOf(index) * 2]
    const gap = index => Math.abs((call(index) ?? Infinity) - at)
    if (gap(0) !== gap(28)) return gap(0) < gap(28) ? 0 : 28
  }
  return dir > 0 ? 0 : 28
}

function observations(rows, schedule, now, history) {
  const result = new Map()
  const clock = serviceClock(now)
  for (const [id, last] of history) {
    if (now - last.updatedAt >= 180_000 || last.date !== clock.date) history.delete(id)
  }
  for (const row of rows) {
    const line = toeiLine.get(row?.['odpt:railway'])
    const number = row?.['odpt:trainNumber']
    const dir = directions.get(tail(row?.['odpt:railDirection']))
    if (!line || !dir || !fresh(row, now, 120_000)) continue
    if (typeof number !== 'string' || !/^[A-Za-z0-9_-]{1,24}$/.test(number)) continue
    const updatedAt = Date.parse(row['dc:date'])
    const id = 'live-' + line + '-' + number
    if (result.get(id)?.updatedAt >= updatedAt) continue
    const previous = history.get(id)
    const trip = schedule[line].byNumber.get(number)
    const delay = Number.isFinite(row['odpt:delay']) ? row['odpt:delay'] : null
    const scheduledAt = clock.seconds - (now - updatedAt) / 1000 - (delay ?? 0)
    const destId = row['odpt:destinationStation']?.[0]
    let from = stationIndex(line, row['odpt:fromStation'])
    let to = row['odpt:toStation'] == null ? null : stationIndex(line, row['odpt:toStation'])
    if (from < 0 || (to != null && to < 0)) continue
    if (line === 'E') {
      if (from === 0) from = tochomaeIndex(to, previous, trip, scheduledAt, dir)
      if (to === 0 && from !== 1) to = 28
    }
    if (to != null && (to - from) * dir <= 0) continue
    let destinationIndex = lineExit(line, dir, destId)
    if (line === 'E' && destinationIndex === 0 && dir === 1 && from > 0) destinationIndex = 28
    if ((destinationIndex - (to ?? from)) * dir < 0) continue
    const list = stops[line]
    const origin = dir === 1 ? 0 : list.length - 1
    const stopIndices = trip && trip.indices.at(-1) === destinationIndex
      && (from - trip.indices[0]) * dir >= 0 && (destinationIndex - trip.indices[0]) * dir > 0
      ? trip.indices
      : Array.from({ length: Math.abs(destinationIndex - origin) + 1 }, (_, i) => origin + i * dir)
    let progress = 0
    let segmentSeconds = 0
    let departure = null
    if (to != null) {
      const distance = list[to].d - list[from].d
      const call = trip?.indices.indexOf(from) ?? -1
      const timed = call >= 0 && trip.indices[call + 1] === to
      const run = timed ? trip.times[call * 2 + 2] - trip.times[call * 2 + 1] : Math.abs(distance) / 17 + 22
      // A feed constrains us to a station pair. Estimate motion within that
      // pair, never extrapolate into the next block without a fresh reading.
      const alreadyRunning = previous?.from === from && previous?.to === to
      const fraction = timed ? clamp((scheduledAt - trip.times[2 * call + 1]) / run, 0.12, 0.82) : 0.32
      departure = alreadyRunning ? previous.departure : updatedAt - fraction * run * 1000
      const part = clamp((now - departure) / (run * 1000), 0, 0.97)
      const metres = list[from].d + distance * part
      history.set(id, { date: clock.date, updatedAt, from, to, departure })
      while (from + dir !== to && (metres - list[from + dir].d) * dir >= 0) from += dir
      to = from + dir
      const segment = list[to].d - list[from].d
      segmentSeconds = run * segment / distance
      progress = (metres - list[from].d) / segment
    } else history.set(id, { date: clock.date, updatedAt, from, to, departure })
    result.set(id, {
      id, line, number, from, to, dir, delay, updatedAt, destinationIndex, stopIndices,
      destination: destinationName(line, destId, destinationIndex),
      type: typeName(row['odpt:trainType']), basis: 'live', progress, segmentSeconds,
    })
  }
  return [...result.values()]
}

export function makeLive({ fetcher = (url, init) => globalThis.fetch(url, init), clock = Date.now, key = '' } = {}) {
  const sources = makeSources(fetcher, clock)
  const scheduleFor = registeredSchedule(key, async (url, limit) => (await requestJSON(fetcher, url, limit)).json)
  const history = new Map()
  return async function readLive() {
    const snapshot = await sources()
    const now = clock()
    const { day, seconds } = serviceClock(now)
    const schedule = await scheduleFor(day, now)
    const statuses = lineStatuses(snapshot, now)
    const trains = observations(snapshot.vehicles, schedule, now, history)
    const observed = new Set(trains.map(t => t.line))
    const lines = {}
    const estimates = []
    for (const line of Object.keys(stops)) {
      const source = Object.hasOwn(toei, line) ? snapshot.feeds.toeiStatus : snapshot.feeds.metroStatus
      const info = statuses[line] || { status: 'unknown', text: '運行情報未取得', source: null, updatedAt: null }
      const trainsAvailable = observed.has(line)
      lines[line] = { ...info, stale: source.state === 'stale', trainsAvailable }
      if (info.closed || info.suspended || (trainsAvailable && line !== 'I')) continue
      const calculated = estimateLine(line, schedule[line], seconds, now)
      if (trainsAvailable) {
        // Toei deliberately excludes Meguro–Shirokane-takanawa. Add only
        // timetable predictions in that gap and never a second copy of a train.
        const numbers = new Set(trains.filter(t => t.line === 'I').map(t => t.number))
        estimates.push(...calculated.filter(t => Math.min(t.from, t.to ?? t.from) < 2 && !numbers.has(t.number)))
      } else {
        estimates.push(...calculated)
      }
    }
    return { now, lines, trains, estimates, feeds: snapshot.feeds }
  }
}

// No user/session input or credentials. Reuse only decoded public data and
// the previous public train observations within this isolate.
export const getLive = makeLive()
