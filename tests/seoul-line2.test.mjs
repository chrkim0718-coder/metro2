import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {networkFrom} from '../src/lines.ts'
import {Course} from '../src/course.ts'
import {Simulation} from '../src/simulation.ts'
import {getTrainSpec} from '../src/train/fleet.ts'
import {resolveLanguage} from '../src/i18n.ts'
import {gapAt,isIsland,isRightHand,oppositeSign} from '../src/scene/way.ts'
import {exterior} from '../src/scene/exterior.ts'
import {
  canUseDoors,
  createAlightState,
  findNearbyCabinDoor,
  findNearbyPlatformDoor,
  platformBounds,
  stepPlatformWalk,
} from '../src/scene/platform-walk.ts'

const rail = JSON.parse(fs.readFileSync(new URL('../public/data/rail.json', import.meta.url), 'utf8'))
const tracks = JSON.parse(fs.readFileSync(new URL('../public/data/courses.json', import.meta.url), 'utf8'))
const net = networkFrom(rail)
const line2 = net.L2

test('Seoul Line 2 loop has 43 unique stations (44 stops) totaling 48.1 km from City Hall to City Hall', () => {
  assert.equal(line2.stops.length, 44)
  assert.equal(line2.stops[0].name, '시청')
  assert.equal(line2.stops[0].code, '201')
  assert.equal(line2.stops[10].name, '성수')
  assert.equal(line2.stops[15].name, '잠실')
  assert.equal(line2.stops[21].name, '강남')
  assert.equal(line2.stops[33].name, '신도림')
  assert.equal(line2.stops[36].name, '당산')
  assert.equal(line2.stops[37].name, '합정')
  assert.equal(line2.stops[42].name, '충정로')
  assert.equal(line2.stops[43].name, '시청')
  assert.equal(line2.length, 48100)
})

test('Inner loop (dir=1) and Outer loop (dir=-1) complete full automatic runs with exact station stops', () => {
  for (const dir of [1, -1]) {
    const c = new Course(line2, dir, tracks)
    const start = dir === 1 ? 0 : line2.stops.length - 1
    const sim = new Simulation(c, {line: line2, start, dir}, 'ride')
    const visited = [sim.current.stop.name]
    let steps = 0
    while (sim.phase !== 'end' && steps < 40000) {
      const prev = sim.current.index
      sim.step(0.25)
      if (sim.current.index !== prev) visited.push(sim.current.stop.name)
      steps++
    }
    assert.equal(sim.phase, 'end', `dir ${dir} did not reach end`)
    assert.equal(visited.length, 44, `dir ${dir} visited ${visited.length} stops`)
    assert.equal(visited[0], '시청')
    assert.equal(visited.at(-1), '시청')
  }
})

test('All track gradients are within 35‰ and station platforms are level', () => {
  for (const dir of [1, -1]) {
    const c = new Course(line2, dir, tracks)
    for (let d = 0; d < c.length; d += 5) {
      assert.ok(Math.abs(c.grade(d)) < 0.035, `Excessive grade at dir=${dir} d=${d}: ${c.grade(d)}`)
    }
    for (const st of c.stations) {
      assert.ok(Math.abs(c.grade(st.d)) < 0.0001, `Station ${st.stop.name} not level`)
      assert.ok(Math.abs(c.frame(st.d).y - st.railZ) < 0.02, `Elevation mismatch at ${st.stop.name}`)
    }
  }
})

test('Surface and underground zones plus Han River water crossings are correctly mapped', () => {
  const c = new Course(line2, 1, tracks)
  assert.equal(c.tunnel(0), true, '시청은 지하')
  assert.equal(c.tunnel(7800), false, '뚝섬은 지상')
  assert.equal(c.tunnel(13500), false, '잠실철교는 지상')
  assert.equal(c.tunnel(20900), true, '강남은 지하')
  assert.equal(c.tunnel(33600), false, '구로디지털단지는 지상')
  assert.equal(c.tunnel(40100), false, '당산은 지상')
  assert.equal(c.tunnel(42100), true, '합정은 지하')
  assert.equal(c.track.water.length, 2, '잠실철교 & 당산철교 2개 한강 도하 구간')
})

test('Station entry, deceleration, stop, door cycle, and departure phases work in sequence', () => {
  const c = new Course(line2, 1, tracks)
  const sim = new Simulation(c, {line: line2, start: 0, dir: 1}, 'ride')
  const phases = new Set([sim.phase])
  let departed = false
  let arrived = false
  for (let i = 0; i < 600; i++) {
    sim.step(0.25)
    phases.add(sim.phase)
    if (sim.phase === 'driving') departed = true
    if (departed && sim.current.index === 1 && sim.phase === 'open') {
      arrived = true
      break
    }
  }
  assert.ok(phases.has('open'))
  assert.ok(phases.has('closing'))
  assert.ok(phases.has('closed'))
  assert.ok(phases.has('driving'))
  assert.ok(phases.has('stopped'))
  assert.ok(phases.has('opening'))
  assert.equal(arrived, true, '시청(201) -> 을지로입구(202) 진입/감속/정차/출입문 개폐 완료')
  assert.equal(sim.current.stop.name, '을지로입구')
})

test('Manual driving door interlock, power notches, emergency brake, and stop scoring', () => {
  const c = new Course(line2, 1, tracks)
  const sim = new Simulation(c, {line: line2, start: 0, dir: 1}, 'drive')
  assert.equal(sim.phase, 'open')
  sim.setNotch(5)
  assert.equal(sim.phase, 'open', '출입문 열림 상태에서는 출발 불가')
  sim.useDoor()
  sim.step(4)
  assert.equal(sim.phase, 'closed')
  sim.setNotch(4)
  assert.equal(sim.phase, 'driving')
  sim.step(8)
  assert.ok(sim.velocity > 15)
  sim.setNotch(-9)
  sim.step(12)
  assert.equal(sim.speed, 0)
})

test('Platform clearance at all 44 stops on both inner and outer tracks', () => {
  for (const dir of [1, -1]) {
    const c = new Course(line2, dir, tracks)
    for (const st of c.stations) {
      for (const z of line2.train.doors) {
        const gap = st.edge - c.bodyEdge(st.d, z, st.side)
        assert.ok(gap > 0.03 && gap < 0.6, `Bad door gap at ${st.stop.name} dir=${dir}: ${gap}`)
      }
    }
  }
})

test('Seoul Metro 2000-series 10-car consist specification', () => {
  const spec = getTrainSpec('L2')
  assert.equal(spec.series, '2000')
  assert.equal(spec.count, 10)
  assert.equal(spec.length, 20)
  assert.equal(spec.width, 3.12)
  assert.equal(spec.gauge, 1.435)
  assert.equal(spec.doors.length, 4)
  assert.ok(spec.wire > 0)
})

test('Language resolution defaults to Korean and supports English', () => {
  assert.equal(resolveLanguage('', null, ['ko-KR']), 'ko')
  assert.equal(resolveLanguage('?lang=en', null, ['ko-KR']), 'en')
  assert.equal(resolveLanguage('', 'en', ['ko-KR']), 'en')
})

test('Seoul Line 2 uses right-hand traffic on both inner and outer loops', () => {
  for (const dir of [1, -1]) {
    const c = new Course(line2, dir, tracks)
    assert.equal(isRightHand(c), true)
    assert.equal(oppositeSign(c), -1)

    const cityHall = c.stations.find(s => s.stop.name === '시청')
    const gangnam = c.stations.find(s => s.stop.name === '강남')
    const hongdae = c.stations.find(s => s.stop.name === '홍대입구')
    assert.ok(cityHall && gangnam && hongdae)

    // 섬식(시청·홍대입구): 좌측 승강장(-1), 대향선로는 좌측으로 넓게 벌어짐
    assert.equal(cityHall.side, -1, `시청(dir=${dir})은 섬식 좌측 문`)
    assert.equal(isIsland(c, cityHall), true)
    assert.ok(gapAt(c, cityHall.d) < -10, `시청 대향선로는 좌측 섬식 간격: ${gapAt(c, cityHall.d)}`)

    assert.equal(hongdae.side, -1, `홍대입구(dir=${dir})은 섬식 좌측 문`)
    assert.equal(isIsland(c, hongdae), true)
    assert.ok(gapAt(c, hongdae.d) < -10)

    // 상대식(강남): 우측 승강장(+1), 대향선로는 좌측 -3.86m
    assert.equal(gangnam.side, 1, `강남(dir=${dir})은 상대식 우측 문`)
    assert.equal(isIsland(c, gangnam), false)
    assert.equal(gapAt(c, gangnam.d), -3.86)

    // 외부 카메라가 음수 gapAt에서도 유효한 범위를 유지
    const cam = exterior(c, gangnam.d, gangnam.side, 0, 0, 0)
    assert.ok(Number.isFinite(cam.x) && Number.isFinite(cam.height))
  }
})

test('Cabin alighting, platform walking bounds, and re-boarding work across inner/outer loops and island/side stations', () => {
  for (const dir of [1, -1]) {
    const c = new Course(line2, dir, tracks)
    const testStops = [dir === 1 ? 0 : 43, 9, 21, 38] // 시청(섬식), 뚝섬(지상 상대식), 강남(지하 상대식), 홍대입구(섬식)
    for (const startIdx of testStops) {
      const sim = new Simulation(c, { line: line2, start: startIdx, dir }, 'ride')
      const st = sim.current

      // 정차 + 문 열림 상태에서는 승하차 가능
      assert.equal(canUseDoors(sim), true, `dir=${dir} ${st.stop.name} 정차·개방 시 승하차 가능`)

      // 객실 문 근처에서 하차 위치 계산
      const doorZ = line2.train.doors.at(-1)
      const cabinDoor = findNearbyCabinDoor(c, sim.position, 0, doorZ + 0.05)
      assert.ok(cabinDoor, `객실 문 감지 실패: ${st.stop.name}`)

      const walk = createAlightState(c, st, sim.position, 0, cabinDoor, { offset: 0, seat: 0, rotX: 0, rotY: 0 })
      const bounds = platformBounds(c, st)
      assert.ok(walk.x >= bounds.minX && walk.x <= bounds.maxX, `하차 X가 승강장 경계 내부여야 함`)
      assert.ok(walk.d >= bounds.minD && walk.d <= bounds.maxD, `하차 D가 승강장 경계 내부여야 함`)
      assert.ok(Math.abs(walk.x) >= st.edge + 0.48 - 1e-6, `선로 추락 방지 경계 준수`)

      // 승강장 끝/선로 방향으로 크게 이동해도 경계 밖으로 나가지 않음
      stepPlatformWalk(c, st, walk, 500, 500)
      assert.ok(walk.x >= bounds.minX && walk.x <= bounds.maxX)
      assert.ok(walk.d >= bounds.minD && walk.d <= bounds.maxD)
      stepPlatformWalk(c, st, walk, -1000, -1000)
      assert.ok(walk.x >= bounds.minX && walk.x <= bounds.maxX)
      assert.ok(walk.d >= bounds.minD && walk.d <= bounds.maxD)

      // 3호차 문 앞으로 이동 시 3호차 탑승 감지
      const car3Door = findNearbyCabinDoor(c, sim.position, 2, line2.train.doors[1])
      assert.ok(car3Door)
      walk.d = car3Door.doorD
      walk.x = st.side * (st.edge + 1.0)
      const boardDoor = findNearbyPlatformDoor(c, sim.position, st, walk.d, walk.x)
      assert.ok(boardDoor, `승강장에서 재탑승 문 감지 실패: ${st.stop.name}`)
      assert.equal(boardDoor.carIndex, 2, '3호차(index=2)로 정확히 재탑승')

      // 문이 닫히고 열차가 출발하면 승하차 차단
      sim.useDoor()
      sim.step(6)
      assert.equal(canUseDoors(sim), false, '출발 후에는 승하차 불가')
    }
  }
})

test('Unattended train auto-departs on dwell schedule and next train arrives at platform for boarding', () => {
  const c = new Course(line2, 1, tracks)
  for (const startIdx of [0, 21]) { // 시청(0), 강남(21)
    const sim = new Simulation(c, { line: line2, start: startIdx, dir: 1 }, 'drive')
    const st = sim.current
    // 플레이어가 승강장으로 하차해 열차가 unattended 상태가 되어도 정차 타이머가 계속 진행되어 자동 출발
    sim.unattended = true
    assert.equal(canUseDoors(sim), true)

    let sawClosing = false
    let departed = false
    for (let i = 0; i < 120; i++) {
      sim.step(0.25)
      if (sim.phase === 'closing') {
        sawClosing = true
        assert.equal(canUseDoors(sim), false, '출입문 닫힘 중에는 탑승 불가')
      }
      if (sim.phase === 'driving' && sim.position > st.d + 20) {
        departed = true
        assert.equal(canUseDoors(sim), false, '출발 후에는 재탑승 불가')
        break
      }
    }
    assert.equal(sawClosing, true, `${st.stop.name}: 정차 시간 종료 후 출입문 자동 닫힘`)
    assert.equal(departed, true, `${st.stop.name}: 플레이어 하차와 무관하게 자동 출발`)

    // 다음 열차 진입 후 정차·개문 및 재탑승 가능 확인
    assert.equal(sim.spawnNextTrainFor(st.index), true)
    assert.equal(sim.phase, 'driving')
    assert.equal(canUseDoors(sim), false, '진입 중에는 탑승 불가')

    let arrivedOpen = false
    for (let i = 0; i < 200; i++) {
      sim.step(0.25)
      if (sim.current.index === st.index && sim.phase === 'open' && canUseDoors(sim)) {
        arrivedOpen = true
        break
      }
    }
    assert.equal(arrivedOpen, true, `${st.stop.name}: 다음 열차 도착 및 출입문 개방`)
    assert.ok(Math.abs(sim.position - st.d) < 1.5, '다음 열차가 정확한 정지 위치에 정차')
    const doorD = st.d + c.halfTrain - (4 + 0.5) * c.lengthOfCar - line2.train.doors[3]
    const door = findNearbyPlatformDoor(c, sim.position, st, doorD, st.side * (st.edge + 1.0))
    assert.ok(door, `${st.stop.name}: 다음 열차 문 앞에서 탑승 가능`)
    assert.equal(door.carIndex, 4)
  }
})

test('Seongsu branch (L2S, 4 cars) and Sinjeong branch (L2J, 6 cars) complete bidirectional runs with valid clearance', () => {
  assert.equal(net.L2S.stops.length, 5)
  assert.equal(net.L2S.train.count, 4)
  assert.equal(net.L2S.stops[0].name, '성수')
  assert.equal(net.L2S.stops.at(-1).name, '신설동')

  assert.equal(net.L2J.stops.length, 5)
  assert.equal(net.L2J.train.count, 6)
  assert.equal(net.L2J.stops[0].name, '신도림')
  assert.equal(net.L2J.stops.at(-1).name, '까치산')

  for (const code of ['L2S', 'L2J']) {
    const line = net[code]
    for (const dir of [1, -1]) {
      const c = new Course(line, dir, tracks)
      const start = dir === 1 ? 0 : line.stops.length - 1
      const sim = new Simulation(c, { line, start, dir }, 'ride')
      let steps = 0
      while (sim.phase !== 'end' && steps < 10000) {
        sim.step(0.25)
        steps++
      }
      assert.equal(sim.phase, 'end', `${code} dir=${dir} did not finish`)
      assert.equal(sim.results.length, 4, `${code} dir=${dir} should record 4 arrivals`)
    }
  }
})

test('Timetable schedule, ride comfort, and weighted stop evaluation produce valid breakdowns', () => {
  const c = new Course(line2, 1, tracks)
  const sim = new Simulation(c, { line: line2, start: 0, dir: 1 }, 'ride')
  assert.ok(sim.targetScheduledSec > 0, 'Target station has scheduled arrival time')
  assert.equal(sim.comfort, 100, 'Initial comfort starts at 100%')

  let steps = 0
  while (sim.results.length < 1 && steps < 2000) {
    sim.step(0.25)
    steps++
  }
  assert.equal(sim.results.length, 1)
  const r = sim.results[0]
  assert.ok(r.precisionScore >= 0 && r.precisionScore <= 100)
  assert.ok(r.comfortScore >= 0 && r.comfortScore <= 100)
  assert.ok(r.punctualityScore >= 0 && r.punctualityScore <= 100)
  assert.ok(r.score >= 0 && r.score <= 100)
})
