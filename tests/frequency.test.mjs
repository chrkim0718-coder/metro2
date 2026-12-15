import assert from 'node:assert/strict'
import {test} from 'node:test'
import service from '../server/data/metro-service.json' with {type:'json'}
import {localSchedule} from '../server/timetable.mjs'
import {stops} from '../server/rail.mjs'

test('frequency model stores pooled statistics without individual train timings', () => {
  assert.equal(Object.keys(service.timings).length,10)
  for (const day of ['Weekday','SaturdayHoliday']) {
    for (const [line, groups] of Object.entries(service[day])) {
      for (const {dir,anchor,patterns,first,last} of groups) {
        assert.ok([-1,1].includes(dir))
        const {travel,dwell} = service.timings[line][dir]
        assert.ok(stops[line][anchor] && first < last && first%600===0 && last%600===0)
        assert.equal(travel.length,stops[line].length)
        assert.equal(dwell.length,travel.length)
        assert.ok(dwell.every(t=>t>=15 && t<=120))
        assert.ok(travel.every((t,i)=>stops[line][i+dir] ? t>0 : t===0))
        for (const pattern of patterns) {
          assert.deepEqual(Object.keys(pattern).sort(),['hours','indices','type'])
          assert.equal(pattern.hours.length,22)
          assert.ok(pattern.hours.every(n=>Number.isInteger(n)&&n>=0))
          assert.ok(pattern.indices.every((j,i)=>stops[line][j]&&(!i||(j-pattern.indices[i-1])*dir>0)))
        }
      }
      const schedule=localSchedule(day)[line]
      assert.equal(schedule.basis,'pattern')
      assert.ok(schedule.trips.every(t=>/^P[0-9]+$/.test(t.number)))
    }
  }
})
