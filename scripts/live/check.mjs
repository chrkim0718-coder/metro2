// Optional, networked smoke test. The regular test suite is entirely local.
import assert from 'node:assert/strict'
import { getLive } from '../../server/live.mjs'
import { stops } from '../../server/rail.mjs'

const result = await getLive()
const jst = ms => ms ? new Date(ms).toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' }) : '—'
console.log('JST', jst(result.now))
console.table(Object.entries(result.feeds).map(([source, feed]) => ({
  source, state: feed.state, fetched: jst(feed.fetchedAt), observed: jst(feed.sourceAt),
})))
const vehicles = [...result.trains, ...result.estimates]
assert.equal(new Set(vehicles.map(t => t.id)).size, vehicles.length)
for (const t of vehicles) {
  assert.ok(stops[t.line][t.from] && stops[t.line][t.destinationIndex], t.id)
  assert.ok(t.to == null || t.to - t.from === t.dir, t.id)
  assert.ok((t.destinationIndex - t.from) * t.dir >= 0, t.id)
  assert.ok(t.progress >= 0 && t.progress <= 1, t.id)
}
console.table(Object.entries(result.lines).map(([line, state]) => {
  const count = basis => vehicles.filter(t => t.line === line && t.basis === basis).length
  return { line, status: state.status, live: count('live'), timetable: count('timetable'), pattern: count('pattern') }
}))
if (['toeiTrains', 'toeiStatus', 'metroStatus'].some(key => result.feeds[key].state !== 'ok')) {
  console.error('接続状況・配信時刻を確認してください。未取得の列車は推定に切り替わります。')
  process.exitCode = 1
}
