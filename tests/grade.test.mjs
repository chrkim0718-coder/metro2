import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {networkFrom} from '../src/lines.ts'
import {Course} from '../src/course.ts'
import {Simulation} from '../src/simulation.ts'
import {GradeProfile, GRAVITY, classifyGrade, gradeAcceleration} from '../src/grade.ts'
import {SEOUL_LINE2_GRADES} from '../src/grade-data.ts'

const rail = JSON.parse(fs.readFileSync(new URL('../public/data/rail.json', import.meta.url), 'utf8'))
const tracks = JSON.parse(fs.readFileSync(new URL('../public/data/courses.json', import.meta.url), 'utf8'))
const net = networkFrom(rail)
const line2 = net.L2

function createDrivingSim(course, startIdx, position, speedMs, notch) {
  const sim = new Simulation(course, {line: course.line, start: startIdx, dir: course.dir}, 'drive')
  sim.useDoor()
  sim.step(4) // doors closed
  sim.setNotch(1) // depart -> phase='driving'
  sim.position = position
  sim.speed = speedMs
  sim.accel = 0
  sim.setNotch(notch)
  return sim
}

test('Grade acceleration uses a_grade = -g * sin(theta) accurately', () => {
  assert.equal(gradeAcceleration(0), 0)
  const up30 = gradeAcceleration(30)
  const expectedUp30 = -GRAVITY * Math.sin(Math.atan(0.03))
  assert.ok(Math.abs(up30 - expectedUp30) < 1e-9)
  assert.ok(up30 < -0.29 && up30 > -0.30)

  const down30 = gradeAcceleration(-30)
  assert.ok(Math.abs(down30 + up30) < 1e-9)
  assert.ok(down30 > 0.29)

  assert.equal(classifyGrade(30), 'UPHILL')
  assert.equal(classifyGrade(-30), 'DOWNHILL')
  assert.equal(classifyGrade(0), 'LEVEL')
  assert.equal(classifyGrade(0.2), 'LEVEL')
})

test('Direction reversal (dir=1 vs dir=-1) mirrors chainage and flips gradient sign', () => {
  const cInner = new Course(line2, 1, tracks)
  const cOuter = new Course(line2, -1, tracks)
  const L = cInner.length

  // Check Wangsimni~Hanyang Univ. ramp midpoint (d=6220 on inner loop: +32‰ UPHILL)
  const dInner = 6220
  const dOuter = L - dInner
  const sInner = cInner.gradeSample(dInner)
  const sOuter = cOuter.gradeSample(dOuter)

  assert.equal(sInner.type, 'UPHILL')
  assert.equal(sOuter.type, 'DOWNHILL')
  assert.ok(Math.abs(sInner.gradientPermille - 32) < 0.01)
  assert.ok(Math.abs(sOuter.gradientPermille + 32) < 0.01)

  // Check Jamsillaru~Jamsil ramp midpoint (d=14920 on inner loop: -33‰ DOWNHILL)
  const jInner = cInner.gradeSample(14920)
  const jOuter = cOuter.gradeSample(L - 14920)
  assert.equal(jInner.type, 'DOWNHILL')
  assert.equal(jOuter.type, 'UPHILL')
  assert.ok(Math.abs(jInner.gradientPermille + 33) < 0.01)
  assert.ok(Math.abs(jOuter.gradientPermille - 33) < 0.01)
})

test('All 8 priority Seoul Line 2 sections are configured with partial-span ramps and smooth transitions', () => {
  const sections = new Set(SEOUL_LINE2_GRADES.map(s => s.section))
  for (const name of [
    '왕십리~한양대',
    '신림~신대방',
    '잠실나루~잠실',
    '대림~신도림',
    '역삼~강남',
    '서초~방배',
    '사당~낙성대',
    '영등포구청~당산',
  ]) {
    assert.ok(sections.has(name), `Missing priority section: ${name}`)
  }

  // Verify no unverified segment is falsely marked VERIFIED
  for (const seg of SEOUL_LINE2_GRADES) {
    assert.equal(seg.reliability, 'ESTIMATED')
    assert.ok(seg.distanceEnd > seg.distanceStart)
    assert.ok(Math.abs(seg.gradientPermille) < 35)
  }

  // Verify smooth interpolation (no abrupt step jump > 2‰ per 1 m)
  const c = new Course(line2, 1, tracks)
  let prev = c.gradePermille(0)
  for (let d = 1; d <= c.length; d += 1) {
    const cur = c.gradePermille(d)
    assert.ok(Math.abs(cur - prev) < 2.0, `Abrupt grade jump at d=${d}: ${prev} -> ${cur}`)
    prev = cur
  }

  // Verify all 44 station platforms remain strictly level
  for (const dir of [1, -1]) {
    const course = new Course(line2, dir, tracks)
    for (const st of course.stations) {
      assert.ok(Math.abs(course.gradePermille(st.d)) < 0.001, `Station ${st.stop.name} (dir=${dir}) not level`)
    }
  }
})

test('1. Level section maintains baseline driving performance', () => {
  const c = new Course(line2, 1, tracks)
  // City Hall (0m) -> Euljiro 1-ga (700m) has no grade segment -> 0‰ level
  assert.equal(c.gradePermille(300), 0)
  const sim = createDrivingSim(c, 0, 200, 0, 5)
  sim.step(6)
  // At P5 (accel=3.0 km/h/s = 0.8333 m/s^2 minus small drag and jerk ramp), ~16-18 km/h after 6s
  assert.ok(sim.velocity > 14 && sim.velocity < 20, `Unexpected level speed: ${sim.velocity}`)
  // Coasting on level slowly decelerates due to drag only (after traction jerk settles)
  sim.setNotch(0)
  sim.step(1)
  const vBeforeCoast = sim.velocity
  sim.step(8)
  assert.ok(sim.velocity < vBeforeCoast && sim.velocity > vBeforeCoast - 1.5)
})

test('2. Uphill reduces acceleration at identical power notch and decelerates when coasting', () => {
  const c = new Course(line2, 1, tracks)
  // Level baseline at d=200 (0‰) vs Uphill on Wangsimni~Hanyang Univ. ramp at d=6050 (+32‰)
  const simLevel = createDrivingSim(c, 0, 200, 8, 3)
  const simUphill = createDrivingSim(c, 7, 6050, 8, 3)
  assert.ok(c.gradePermille(6050) > 30)

  simLevel.step(5)
  simUphill.step(5)
  assert.ok(
    simUphill.velocity < simLevel.velocity - 3.5,
    `Expected uphill speed (${simUphill.velocity.toFixed(1)}) significantly below level (${simLevel.velocity.toFixed(1)})`
  )

  // Coasting on +32‰ uphill should lose speed markedly faster than on level
  const coastLevel = createDrivingSim(c, 0, 200, 14, 0)
  const coastUphill = createDrivingSim(c, 7, 6050, 14, 0)
  coastLevel.step(5)
  coastUphill.step(5)
  assert.ok(coastUphill.velocity < coastLevel.velocity - 4.0)
})

test('3. Downhill naturally increases speed when coasting', () => {
  const c = new Course(line2, 1, tracks)
  // Jamsillaru (14400) -> Jamsil (15400) ramp at d=14720 (-33‰ DOWNHILL)
  assert.ok(c.gradePermille(14720) < -30)
  const sim = createDrivingSim(c, 14, 14720, 10, 0) // 36 km/h, coasting (N)
  const v0 = sim.velocity
  sim.step(6)
  assert.ok(
    sim.velocity > v0 + 4.5,
    `Expected downhill coasting speed increase: ${v0.toFixed(1)} -> ${sim.velocity.toFixed(1)} km/h`
  )
})

test('4. Downhill braking increases stopping distance compared to level track', () => {
  const c = new Course(line2, 1, tracks)
  // Start both at 14 m/s (~50.4 km/h) with B4 service braking
  const levelStart = 150
  const downStart = 35280 // Daerim~Sindorim -34‰ downhill ramp (35220..35860)
  assert.ok(c.gradePermille(downStart) < -30)

  const simLevel = createDrivingSim(c, 0, levelStart, 14, -4)
  const simDown = createDrivingSim(c, 32, downStart, 14, -4)

  // Reported brakingDistance indicator should already reflect longer distance on downhill
  assert.ok(simDown.brakingDistance > simLevel.brakingDistance * 1.3)

  simLevel.step(40)
  simDown.step(40)
  const distLevel = simLevel.position - levelStart
  const distDown = simDown.position - downStart

  assert.equal(simLevel.speed, 0)
  assert.ok(
    distDown > distLevel * 1.4,
    `Expected downhill stopping distance (${distDown.toFixed(1)}m) >> level (${distLevel.toFixed(1)}m)`
  )
})

test('5 & 6. Station entry, stopping, inter-station distances, and forward profile work across steep sections', () => {
  for (const dir of [1, -1]) {
    const c = new Course(line2, dir, tracks)
    // Verify total track length and inter-station distance monotonicity are preserved
    assert.equal(c.length, 48100)
    for (let i = 1; i < c.stations.length; i++) {
      assert.ok(c.stations[i].d > c.stations[i - 1].d)
    }

    // Run through Wangsimni -> Hanyang Univ. (steep ramp) with driverAssist
    const startIdx = dir === 1 ? 7 : 35 // Wangsimni (idx 7 inner) or Hanyang Univ. (idx 8 -> travelIndex 35 outer)
    const sim = new Simulation(c, {line: line2, start: c.stations[startIdx].i, dir}, 'drive')
    sim.driverAssist = true
    sim.useDoor()
    sim.step(4)
    sim.setNotch(5)
    sim.step(200)
    assert.equal(sim.phase, 'stopped', `dir=${dir} failed to stop at next station (rem=${sim.remaining})`)
    assert.ok(Math.abs(sim.lastError) < 0.3, `dir=${dir} stop error too large: ${sim.lastError}`)
  }

  // Forward profile & nextChange lookahead
  const c = new Course(line2, 1, tracks)
  const sampleBeforeRamp = c.gradeSample(5700, 3000) // at Wangsimni station
  assert.equal(sampleBeforeRamp.type, 'LEVEL')
  assert.ok(sampleBeforeRamp.nextChange)
  assert.equal(sampleBeforeRamp.nextChange.gradientPermille, 32)
  assert.equal(sampleBeforeRamp.nextChange.type, 'UPHILL')
  assert.ok(Math.abs(sampleBeforeRamp.nextChange.distance - 220) < 1)

  const fwd = c.forwardGradeProfile(5700, 1200, 48)
  assert.equal(fwd.points.length, 49)
  assert.ok(fwd.markers.length >= 1)
  assert.ok(fwd.points.at(-1).relElevation > 15)
})

test('7. Sections and profiles without grade data operate normally', () => {
  // Empty GradeProfile
  const empty = new GradeProfile([], 10000, 1)
  assert.equal(empty.gradePermilleAt(5000), 0)
  const s = empty.sample(5000)
  assert.equal(s.type, 'LEVEL')
  assert.equal(s.nextChange, null)

  // Unmapped Seoul Line 2 section (Hongik Univ. -> Sinchon: 43200..44500)
  const c = new Course(line2, 1, tracks)
  for (let d = 43200; d <= 44500; d += 50) {
    assert.equal(c.gradePermille(d), 0)
  }
  const sim = new Simulation(c, {line: line2, start: 38, dir: 1}, 'ride')
  for (let i = 0; i < 600 && sim.current.index === 38; i++) sim.step(0.25)
  assert.equal(sim.current.stop.name, '신촌')
})
