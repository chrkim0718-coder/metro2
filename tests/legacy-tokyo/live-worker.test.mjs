import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { setImmediate } from 'node:timers/promises'
import { makeLive } from '../server/live.mjs'
import { requestJSON } from '../server/feeds.mjs'
import { stops } from '../server/rail.mjs'
import timetable from '../server/data/toei.json' with { type: 'json' }

test('generated Worker inputs match the map and the bundled Toei timetable', () => {
  const file = path => readFileSync(new URL('../' + path, import.meta.url))
  const network = JSON.parse(file('public/data/rail.json'))
  assert.deepEqual(stops, Object.fromEntries(Object.entries(network).map(([code, line]) => [code, line.stops])))
  assert.deepEqual(timetable, JSON.parse(gunzipSync(file('server/data/toei.json.gz'))))
})

test('stream decoder preserves split UTF-8 characters and cancels oversized bodies', async () => {
  const content = { message:'運行情報　列車 🚇' }
  const bytes = new TextEncoder().encode(JSON.stringify(content))
  const fetcher = async () => new Response(new ReadableStream({
    start(controller) {
      for (const byte of bytes) controller.enqueue(Uint8Array.of(byte))
      controller.close()
    },
  }))
  assert.deepEqual((await requestJSON(fetcher, 'https://example.invalid/')).json, content)
  let cancelled = false
  const large = async () => new Response(new ReadableStream({
    start(c) { c.enqueue(bytes) },
    cancel() { cancelled = true },
  }))
  await assert.rejects(requestJSON(large, 'https://example.invalid/', 5), /size limit/)
  assert.ok(cancelled)
})

test('the hosted Worker rejects redirects without a second request', async () => {
  let calls = 0
  let cancelled = false
  const fetcher = async (url, init) => {
    calls++
    assert.equal(url, 'https://example.invalid/train')
    assert.equal(init.redirect, 'manual')
    return new Response(new ReadableStream({cancel(){cancelled=true}}), {
      status:302, headers:{Location:'https://other.invalid/'}
    })
  }
  await assert.rejects(requestJSON(fetcher, 'https://example.invalid/train'), {status:302})
  assert.equal(calls, 1)
  assert.equal(cancelled, true)
})

test('a concurrent Worker request never awaits another invocation’s upstream I/O', async () => {
  let now = Date.parse('2026-12-12T12:00:00+09:00')
  let calls = 0
  let gate = Promise.withResolvers()
  const read = makeLive({
    clock:() => now,
    fetcher:async url => {
      calls++
      if (url.endsWith('status.json')) return Response.json({ jp:{ lines:[{ name_alpha:'ginza',status_icon:'heijou' }] } })
      if (url.includes('TrainInformation')) return Response.json([])
      const date = new Date(now).toISOString()
      await gate.promise
      return Response.json([{
        'odpt:railway':'odpt.Railway:Toei.Mita', 'dc:date':date,
        'odpt:trainNumber':'103T', 'odpt:railDirection':'odpt.RailDirection:Northbound',
        'odpt:fromStation':'odpt.Station:Toei.Mita.Mita',
        'odpt:destinationStation':['odpt.Station:Toei.Mita.NishiTakashimadaira'],
      }])
    },
  })
  async function refresh(warm) {
    const initial = read()
    let concurrent
    const other = read().then(value => { concurrent = value })
    await setImmediate()
    try {
      assert.ok(concurrent, 'second request stalled behind first request')
      assert.equal(concurrent.trains.length, warm ? 1 : 0)
      if (warm) assert.equal(concurrent.trains[0].updatedAt, now - 31_000)
      else assert.ok(concurrent.estimates.some(v => v.line === 'I' && v.basis === 'timetable'))
    } finally {
      gate.resolve()
      await other
    }
    const fresh = await initial
    assert.equal(fresh.trains[0].updatedAt, now)
  }
  await refresh(false)
  assert.equal(calls, 3)
  now += 31_000
  gate = Promise.withResolvers()
  await refresh(true)
  assert.equal(calls, 4)
})
