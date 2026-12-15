// Refresh only the open-licensed timetable snapshot and holiday list.
// See public/licenses/live.md for licenses and what is done with these records.
import { mkdirSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { odptTrip, toei } from '../../server/rail.mjs'

const folder = new URL('../../server/data/', import.meta.url)
mkdirSync(folder, { recursive: true })
const data = { dates: {}, Weekday: {}, SaturdayHoliday: {} }
for (const [code, name] of Object.entries(toei)) {
  for (const day of ['Weekday', 'SaturdayHoliday']) {
    const url = new URL('https://api-public.odpt.org/api/v4/odpt:TrainTimetable')
    url.searchParams.set('odpt:railway', 'odpt.Railway:Toei.' + name)
    url.searchParams.set('odpt:calendar', 'odpt.Calendar:' + day)
    const r = await fetch(url, { signal: AbortSignal.timeout(20_000) })
    if (!r.ok) throw Error('HTTP ' + r.status)
    const rows = await r.json()
    if (!Array.isArray(rows) || rows.length < 100 || rows.length >= 1000) {
      throw Error('Unexpected timetable size for ' + name + ' ' + day + ' ' + rows.length)
    }
    const trips = rows.map(row => {
      const trip = odptTrip(code, row)
      if (!trip) throw Error('Cannot map ' + row['owl:sameAs'])
      return trip
    })
    trips.sort((a, b) => a.times[0] - b.times[0] || a.number.localeCompare(b.number, 'en'))
    data[day][code] = trips
    data.dates[code + '-' + day] = [...new Set(rows.map(row => row['dct:issued']))].sort()
    console.log(code, day, trips.length, data.dates[code + '-' + day].join(', '))
  }
}

const response = await fetch('https://www8.cao.go.jp/chosei/shukujitsu/syukujitsu.csv',
  { signal: AbortSignal.timeout(20_000) })
if (!response.ok) throw Error('Holiday calendar unavailable')
const holidays = Array.from((await response.text()).matchAll(/^(\d{4})\/(\d{1,2})\/(\d{1,2}),/gm))
  .filter(m => +m[1] >= 2025)
  .map(m => [m[1], m[2].padStart(2, '0'), m[3].padStart(2, '0')].join('-'))
if (!holidays.includes('2026-09-22')) throw Error('Unrecognized holiday calendar')
writeFileSync(new URL('holidays.json', folder), JSON.stringify(holidays) + '\n')
writeFileSync(new URL('toei.json.gz', folder), gzipSync(JSON.stringify(data), { level: 9 }))
