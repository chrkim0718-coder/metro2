import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import zlib from 'node:zlib'
import {getStationMeta,koreanInitials,levelLabel,platformLabel,STATION_META,TRANSFER_COLORS,transferLabel} from '../src/station-meta.ts'

test('Compressed Seoul OSM vector atlas (seoul-streets.bin) contains valid geography, streets, buildings, and exits', () => {
  const gz = fs.readFileSync(new URL('../public/data/seoul-streets.bin', import.meta.url))
  const atlas = JSON.parse(zlib.gunzipSync(gz).toString('utf8'))

  assert.equal(atlas.bounds.length, 4)
  assert.ok(atlas.water.length > 50, 'Han River & tributary polygons present')
  assert.ok(atlas.park.length > 500, 'Seoul park polygons present')
  assert.equal(atlas.layers.length, 5, '5-tier road & rail hierarchy present')
  assert.ok(atlas.tiles.length > 50, 'Local street tiles present')
  assert.ok(atlas.places.length > 1000, 'OSM place labels present')
  assert.ok(atlas.detail.tiles.length > 100, 'Building footprint tiles present')
  assert.ok(atlas.detail.gates.length > 300, 'Subway station exit gates present')
  assert.equal(atlas.branches.length, 2, 'Seongsu & Sinjeong branch references present')
})

test('Station metadata covers all 51 Seoul Line 2 main + branch stations and Korean initial search', () => {
  assert.equal(Object.keys(STATION_META).length, 51)
  assert.deepEqual(getStationMeta('201')?.transfers, ['1'])
  assert.deepEqual(getStationMeta('216')?.transfers, ['8'])
  assert.deepEqual(getStationMeta('222')?.transfers, ['신분당'])
  assert.deepEqual(getStationMeta('211-4')?.transfers, ['1', '우이신설'])
  assert.deepEqual(getStationMeta('234-4')?.transfers, ['5'])

  assert.equal(levelLabel('B2', false), '지하 B2')
  assert.equal(levelLabel('B2', true), 'Underground B2')
  assert.equal(levelLabel('고가', true), 'Elevated')
  assert.equal(platformLabel('섬식', true), 'Island')
  assert.equal(transferLabel('신분당', false), '신분당선')
  assert.equal(transferLabel('8', true), 'Line 8')
  assert.ok(TRANSFER_COLORS['8'])

  assert.equal(koreanInitials('강남'), 'ㄱㄴ')
  assert.equal(koreanInitials('시청'), 'ㅅㅊ')
  assert.equal(koreanInitials('동대문역사문화공원'), 'ㄷㄷㅁㅇㅅㅁㅎㄱㅇ')
})
