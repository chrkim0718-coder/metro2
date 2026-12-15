// Build-time only. No Node built-ins are imported by the Worker.
// Toei timetables: 東京都交通局・公共交通オープンデータ協議会, CC BY 4.0.
// https://ckan.odpt.org/dataset/r_train_timetable-toei
// Extract the same stop order used by the map, without bundling track geometry.
import { readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'

const data = new URL('../server/data/', import.meta.url)
const map = JSON.parse(readFileSync(new URL('../public/data/rail.json', import.meta.url), 'utf8'))
const stops = Object.fromEntries(Object.entries(map).map(([code, line]) => [code, line.stops]))
const timetable = JSON.parse(gunzipSync(readFileSync(new URL('toei.json.gz', data))))
if (Object.keys(stops).length !== 14 || stops.E[0].code !== stops.E[28].code || stops.Mb.at(-1).code !== 'M06') {
  throw Error('Unexpected station order')
}
for (const calendar of ['Weekday', 'SaturdayHoliday']) {
  for (const code of 'AISE') {
    const list = timetable[calendar][code]
    if (!list.length || list.some(t => t.indices.some(i => !stops[code][i]))) {
      throw Error('Timetable incompatible with the station order for ' + code)
    }
  }
}
for (const [file, entry] of [['stops.json',stops], ['toei.json',timetable]]) {
  const json = JSON.stringify(entry) + '\n'
  writeFileSync(new URL(file, data), json)
  console.log(file, new TextEncoder().encode(json).byteLength, 'bytes')
}
