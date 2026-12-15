import { test } from 'node:test'
import assert from 'node:assert/strict'
import { setImmediate } from 'node:timers/promises'
import { makeLive } from '../server/live.mjs'
import { serviceTime, stops } from '../server/rail.mjs'
import { localSchedule, serviceClock, tripPosition } from '../server/timetable.mjs'

const jst = value => Date.parse(value + '+09:00')
const start = jst('2026-12-12T08:05:10')
const iso = ms => new Date(ms).toISOString()
const response = (rows, now) => Response.json(rows, { headers: { date: new Date(now).toUTCString() } })
function train(line, number, from, to, direction, destination, now = start) {
  const prefix = 'odpt.Station:Toei.' + line + '.'
  return {
    'odpt:railway': 'odpt.Railway:Toei.' + line,
    'odpt:trainNumber': number, 'odpt:railDirection': 'odpt.RailDirection:' + direction,
    'odpt:fromStation': prefix + from, 'odpt:toStation': to ? prefix + to : null,
    'odpt:destinationStation': [destination.includes(':') ? destination : prefix + destination],
    'odpt:trainType': 'odpt.TrainType:Toei.Local', 'odpt:delay': 0,
    'dc:date': iso(now), 'dct:valid': iso(now + 300_000),
  }
}
function fixture(vehicles = []) {
  const state = {
    now: start, offline: false, calls: 0, vehicles,
    service: [{ 'odpt:railway': 'odpt.Railway:Toei.Mita', 'dc:date': iso(start),
      'odpt:trainInformationText': { ja: '現在、１５分以上の遅延はありません。' } }],
    website: { jp: { lines: [
      { name_alpha: 'marunouchi', status_icon: 'heijou' },
      { name_alpha: 'touzai', status_icon: 'chien', status_info: '遅延', status: 1 },
      { name_alpha: 'hanzoumon', status_icon: 'shuuryou' },
      { name_alpha: 'nanboku', status_icon: 'x', status_info: '運転見合わせ', section: '全線' },
    ] } },
  }
  const fetcher = async (url, options) => {
    state.calls++
    assert.equal(options.redirect, 'manual')
    if (state.offline) throw Error('offline')
    if (String(url).endsWith('status.json')) return response(state.website, state.now)
    return response(String(url).includes('TrainInformation') ? state.service : state.vehicles, state.now)
  }
  const clock = () => state.now
  const read = makeLive({ fetcher, clock })
  return { state, read, fetcher, clock }
}

test('JST service day handles the last train, observed holidays and New Year', () => {
  assert.equal(serviceTime('00:24'), 24 * 3600 + 24 * 60)
  assert.equal(serviceTime('25:02:04'), serviceTime('01:02:04'))
  assert.equal(serviceTime('25:82'), null)
  assert.deepEqual(serviceClock(jst('2026-12-12T00:20:10')),
    { date: '2026-12-11', day: 'Weekday', seconds: 87610 })
  for (const date of ['2026-09-22', '2026-12-30', '2027-01-01', '2027-03-22']) {
    assert.equal(serviceClock(jst(date + 'T08:00:00')).day, 'SaturdayHoliday')
  }
  assert.equal(serviceClock(jst('2026-12-29T08:00:00')).day, 'Weekday')
})

test('both day types have monotone times and positions on all 13 routes and the branch', () => {
  for (const day of ['Weekday', 'SaturdayHoliday']) {
    const schedule = localSchedule(day)
    assert.deepEqual(Object.keys(schedule).sort(), Object.keys(stops).sort())
    for (const [line, { trips, byNumber }] of Object.entries(schedule)) {
      assert.equal(trips.length, byNumber.size)
      assert.equal(new Set(trips.map(t => Math.sign(t.indices.at(-1) - t.indices[0]))).size, 2)
      for (const t of trips) {
        assert.equal(t.indices.length * 2, t.times.length)
        assert.ok(t.indices.every(i => stops[line][i]))
        assert.ok(t.times.every((time, i) => !i || time > t.times[i-1]))
        assert.ok(t.times[0] > 4 * 3600 && t.times.at(-1) < 26 * 3600)
        assert.equal(tripPosition(line, t, t.times[0] - 1), null)
        assert.equal(tripPosition(line, t, t.times.at(-1)), null)
        const position = tripPosition(line, t, (t.times[1] + t.times[2]) / 2)
        assert.equal(position.to - position.from, position.dir)
        assert.ok(position.progress >= 0 && position.progress < 1)
      }
    }
  }
})

test('published 2026 trunk and peak frequencies are reflected in simulated departures', () => {
  function count(day, line, station, dir, hour) {
    return localSchedule(day)[line].trips.filter(trip => {
      const i = trip.indices.indexOf(station)
      return i >= 0 && Math.sign(trip.indices.at(-1) - station) === dir
        && Math.floor(trip.times[2 * i + 1] / 3600) === hour
    }).length
  }
  for (const day of ['Weekday', 'SaturdayHoliday']) {
    assert.equal(count(day, 'G', 4, 1, 12), 20)
    assert.equal(count(day, 'G', 5, -1, 13), 20)
    assert.equal(count(day, 'M', 5, 1, 14), 15)
    assert.equal(count(day, 'M', 24, -1, 11), 15)
  }
  assert.equal(count('Weekday', 'C', 0, 1, 7), 16)
  assert.equal(count('Weekday', 'T', 11, 1, 18), 20)
  assert.equal(count('SaturdayHoliday', 'C', 19, -1, 8), 6)
})

test('independent source status, branch mirroring, closures and missing routes', async () => {
  const { read } = fixture()
  const { lines, estimates, feeds } = await read()
  assert.equal(Object.keys(lines).length, 14)
  assert.equal(lines.M.status, 'normal')
  assert.deepEqual(lines.Mb, lines.M)
  assert.equal(lines.T.status, 'disrupted')
  assert.equal(lines.I.status, 'normal')
  assert.equal(lines.G.status, 'unknown')
  assert.equal(lines.Z.closed, true)
  assert.equal(lines.N.suspended, true)
  assert.ok(!estimates.some(v => ['Z','N'].includes(v.line)))
  assert.ok(estimates.some(v => v.line === 'T' && v.basis === 'pattern'))
  assert.equal(feeds.metroTrains.state, 'disabled')
})

test('one shared network request per source, smooth motion, stale failover and recovery', async () => {
  const vehicle = () => train('Asakusa', 'EXAMPLE', 'NishiMagome', 'Magome', 'Northbound', 'Oshiage')
  const { read, state } = fixture([vehicle()])
  const results = await Promise.all(Array.from({ length: 8 }, () => read()))
  assert.equal(state.calls, 3)
  assert.equal(results[0].trains.length, 1)
  state.now += 10_000
  const later = await read()
  assert.ok(later.trains[0].progress > results[0].trains[0].progress)
  assert.equal(later.trains[0].updatedAt, start)
  assert.equal(state.calls, 3)
  state.offline = true
  state.now += 21_000
  const stale = await read()
  assert.equal(state.calls, 4)
  assert.equal(stale.feeds.toeiTrains.state, 'stale')
  assert.equal(stale.feeds.metroStatus.state, 'ok')
  assert.equal(stale.trains.length, 0)
  assert.ok(stale.estimates.some(t => t.line === 'A' && t.basis === 'timetable'))
  state.now += 31_000
  const lost = await read()
  assert.equal(lost.lines.M.stale, true)
  assert.equal(lost.lines.M.status, 'unknown')
  state.now += 61_000
  state.offline = false
  state.vehicles = [{ ...vehicle(), 'dc:date': iso(state.now) }]
  const recovered = await read()
  assert.equal(recovered.trains.length, 1)
  assert.equal(recovered.lines.M.status, 'normal')
})

test('E28 starts the loop, appears again before the stem and ends the reverse run', async () => {
  const vehicle = (number, from, to, dir = 'OuterLoop') => train('Oedo', number, from, to, dir,
    dir === 'OuterLoop' ? 'Hikarigaoka' : 'Tochomae')
  const { read } = fixture([
    vehicle('845B', 'Tochomae', null), vehicle('B', 'Tochomae', 'ShinjukuNishiguchi'),
    vehicle('C', 'Shinjuku', 'Tochomae'), vehicle('D', 'Tochomae', 'NishiShinjukuGochome'),
    vehicle('E', 'Tochomae', 'Shinjuku', 'InnerLoop'),
    vehicle('F', 'ShinjukuNishiguchi', 'Tochomae', 'InnerLoop'),
  ])
  const { trains } = await read()
  assert.deepEqual(trains.map(t => [t.from, t.to]), [[0, null], [0, 1], [27, 28], [28, 29], [28, 27], [1, 0]])
})

test('through-running respects the network boundary, invalid and expired records stay out', async () => {
  const toAirport = train('Asakusa', 'A1', 'Mita', 'Sengakuji', 'Southbound',
    'odpt.Station:Keikyu.Airport.HanedaAirportTerminal1and2')
  const { read } = fixture([
    toAirport, { ...toAirport, 'odpt:delay': 120, 'dc:date': iso(start - 10_000) },
    { ...toAirport, 'odpt:trainNumber': 'BadFrom', 'odpt:fromStation': null },
    { ...toAirport, 'odpt:trainNumber': 'Expired', 'dct:valid': iso(start) },
    { ...toAirport, 'odpt:trainNumber': 'Old', 'dc:date': iso(start - 121_000) },
    { ...toAirport, 'odpt:trainNumber': 'Future', 'dc:date': iso(start + 25_000), 'dct:valid': iso(start) },
    train('Arakawa', '1', 'Waseda', null, 'Northbound', 'Minowabashi'),
  ])
  const { trains } = await read()
  assert.equal(trains.length, 1)
  assert.equal(trains[0].destination, '羽田空港第1・第2ターミナル')
  assert.equal(trains[0].destinationIndex, 6)
  assert.equal(trains[0].delay, 0)
})

test('non-covered Mita stations have predictions without duplicating observed trains', async () => {
  const { state, read } = fixture([train('Mita', 'I1', 'Mita', null, 'Northbound', 'NishiTakashimadaira')])
  const trip = localSchedule('SaturdayHoliday').I.trips.find(t => t.indices[0] === 0)
  state.now = jst('2026-12-12T00:00:00') + trip.times[1] * 1000
  state.vehicles[0]['dc:date'] = iso(state.now)
  state.vehicles[0]['dct:valid'] = iso(state.now + 300_000)
  const a = await read()
  assert.equal(a.trains.length, 1)
  assert.ok(a.estimates.some(t => t.line === 'I' && t.number === trip.number))
  assert.ok(a.estimates.filter(t => t.line === 'I').every(t => Math.min(t.from, t.to ?? t.from) < 2))
  state.vehicles[0]['odpt:trainNumber'] = trip.number
  state.now += 31_000
  assert.equal((await read()).estimates.some(t => t.line === 'I' && t.number === trip.number), false)
})

test('offline start has no stale live claim and no ghost trains overnight', async () => {
  const { state, read } = fixture()
  state.offline = true
  const result = await read()
  assert.equal(result.feeds.toeiTrains.state, 'unavailable')
  assert.equal(result.trains.length, 0)
  assert.equal(new Set(result.estimates.map(t => t.line)).size, 14)
  assert.ok(result.estimates.every(t => t.delay === null && t.basis !== 'live'))
  state.now = jst('2026-12-13T02:00:00')
  assert.equal((await read()).estimates.length, 0)
})

test('ODPT consumer key is confined to timetable requests, no key leaks on denial', async () => {
  const { fetcher, clock } = fixture()
  let credentialCalls = 0
  const key = 'synthetic-test-key'
  const read = makeLive({ clock, key, fetcher: async (url, options) => {
    const parsed = new URL(url)
    if (parsed.hostname !== 'api.odpt.org') {
      assert.equal(parsed.searchParams.has('acl:consumerKey'), false)
      return fetcher(url, options)
    }
    assert.equal(parsed.searchParams.get('acl:consumerKey'), key)
    credentialCalls++
    return new Response('unauthorized', { status: 401 })
  } })
  await read()
  await setImmediate()
  const result = await read()
  assert.equal(credentialCalls, 1)
  assert.ok(!JSON.stringify(result).includes(key))
  assert.ok(result.estimates.some(t => t.line === 'G' && t.basis === 'pattern'))
})

test('registered timetable can replace one route without marking it as live', async () => {
  const { fetcher, clock } = fixture()
  const rows = Array.from({ length: 10 }, (_, i) => {
    const from = i % 2 === 0 ? 'Shibuya' : 'OmoteSando'
    const to = i % 2 === 0 ? 'OmoteSando' : 'Shibuya'
    const prefix = 'odpt.Station:TokyoMetro.Ginza.'
    return {
      'odpt:trainNumber': 'G' + i, 'odpt:destinationStation': [prefix + to],
      'odpt:trainType': 'odpt.TrainType:TokyoMetro.Local',
      'odpt:trainTimetableObject': [
        { 'odpt:departureTime': '08:04', 'odpt:departureStation': prefix + from },
        { 'odpt:arrivalTime': '08:06', 'odpt:arrivalStation': prefix + to },
      ],
    }
  })
  const read = makeLive({ clock, key: 'dummy-key', fetcher: async (url, options) => {
    const parsed = new URL(url)
    if (parsed.hostname !== 'api.odpt.org') return fetcher(url, options)
    return response(parsed.searchParams.get('odpt:railway') === 'odpt.Railway:TokyoMetro.Ginza' ? rows : [], clock())
  } })
  await read()
  await setImmediate()
  const result = await read()
  const ginza = result.estimates.filter(t => t.line === 'G')
  assert.equal(ginza.length, 10)
  assert.ok(ginza.every(t => t.basis === 'timetable' && t.to != null))
  assert.ok(result.estimates.some(t => t.line === 'M' && t.basis === 'pattern'))
  assert.equal(result.lines.G.trainsAvailable, false)
  assert.ok(!JSON.stringify(result).includes('dummy-key'))
})

test('HTTP rate limits do not cause repeated retries and expired observations are never live', async () => {
  const { fetcher, state, clock } = fixture()
  let trainRequests = 0
  const read = makeLive({ clock, fetcher: async (url, options) => {
    if (!String(url).includes('odpt:Train?')) return fetcher(url, options)
    trainRequests++
    if (trainRequests === 1) return new Response('blocked', { status: 429 })
    const expired = train('Mita', 'X', 'Mita', null, 'Northbound', 'NishiTakashimadaira', clock())
    expired['dct:valid'] = iso(clock() - 1)
    return response([expired], clock())
  } })
  await read()
  state.now += 90_000
  await read()
  assert.equal(trainRequests, 1)
  state.now += 220_000
  const resumed = await read()
  assert.equal(trainRequests, 2)
  assert.equal(resumed.trains.length, 0)
  assert.equal(resumed.feeds.toeiTrains.state, 'stale')
})
