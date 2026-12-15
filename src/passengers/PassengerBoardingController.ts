import type { Course, Platform } from '../course.ts'
import type { Simulation } from '../simulation.ts'
import type { Train } from '../train/index.ts'
import type { TrainSpec } from '../train/fleet.ts'
import type { PassengerCharacter } from './PassengerCharacter.ts'
import type { PlatformPassengerManager } from './PlatformPassengerManager.ts'
import type { TrainPassengerManager, TrainSlot } from './TrainPassengerManager.ts'

export type BoardingStatus = 'idle' | 'alighting' | 'boarding' | 'done'

interface ActiveBoarder {
  p: PassengerCharacter
  carIndex: number
  doorD: number
  doorZ: number
  targetSlot: TrainSlot | null
}

interface ActiveAlighter {
  p: PassengerCharacter
  carIndex: number
  doorZ: number
}

function trackDirToWorldYaw(course: Course, d: number, dd: number, dl: number): number {
  const f = course.frame(d)
  const wx = dd * f.dx - dl * f.dz
  const wz = dd * f.dz + dl * f.dx
  return Math.atan2(wx, wz)
}

/**
 * Coordinates the full 9-stage boarding & alighting flow synced to Simulation door phases:
 * Alighting passengers exit first, then platform passengers board into open seats/standing spots.
 * Safely resolves all in-flight transfers when doors close so the train is never blocked.
 */
export class PassengerBoardingController {
  private course: Course
  private train: Train
  private spec: TrainSpec
  private platformMgr: PlatformPassengerManager
  private trainMgr: TrainPassengerManager
  private release: (p: PassengerCharacter) => void

  private servicedStation = -1
  private activeStation: Platform | null = null
  private cycleTime = 0
  private boardingStarted = false
  private alighting: ActiveAlighter[] = []
  private boarding: ActiveBoarder[] = []
  status: BoardingStatus = 'idle'

  constructor(
    course: Course,
    train: Train,
    spec: TrainSpec,
    platformMgr: PlatformPassengerManager,
    trainMgr: TrainPassengerManager,
    release: (p: PassengerCharacter) => void
  ) {
    this.course = course
    this.train = train
    this.spec = spec
    this.platformMgr = platformMgr
    this.trainMgr = trainMgr
    this.release = release
  }

  get activeTransferCount(): number {
    return this.alighting.length + this.boarding.length
  }

  update(dt: number, sim: Simulation, activeCar: number, animate: boolean) {
    // Reset serviced station marker once train departs
    if (!sim.stopped) {
      if (this.alighting.length || this.boarding.length) {
        this.finalizeTransfers()
      }
      this.activeStation = null
      this.servicedStation = -1
      this.boardingStarted = false
      this.status = 'idle'
      return
    }

    const doorsOpen = (sim.phase === 'open' || sim.phase === 'opening') && sim.doors > 0.65
    const doorsClosing = sim.phase === 'closing' || sim.phase === 'closed'

    // 1. Trigger a new boarding/alighting cycle when doors open at a stopped station
    if (doorsOpen && this.servicedStation !== sim.current.index) {
      this.beginCycle(sim.current, activeCar)
    }

    // 2. If doors are closing, safely resolve any passenger still in doorway/platform
    if (doorsClosing && (this.alighting.length || this.boarding.length)) {
      this.finalizeTransfers()
      this.status = 'done'
      return
    }

    if (!this.activeStation) return
    this.cycleTime += dt

    // 3. Step A: Update alighting passengers (exit train -> platform)
    this.stepAlighting(dt, this.activeStation, animate)

    // 4. Step B: Start boarding after alighting clears or after 1.3s head start
    if (!this.boardingStarted && (this.alighting.length === 0 || this.cycleTime > 1.3)) {
      this.startBoarding(this.activeStation)
    }

    // 5. Update boarding passengers (platform -> inside train -> seat/stand)
    this.stepBoarding(dt, this.activeStation, animate)

    if (this.alighting.length > 0) this.status = 'alighting'
    else if (this.boarding.length > 0) this.status = 'boarding'
    else if (this.boardingStarted) this.status = 'done'
  }

  private beginCycle(st: Platform, activeCar: number) {
    this.servicedStation = st.index
    this.activeStation = st
    this.cycleTime = 0
    this.boardingStarted = false
    this.alighting.length = 0
    this.boarding.length = 0

    const alighters = this.trainMgr.selectAlighters(6, activeCar)
    for (const p of alighters) {
      // Find nearest door Z in this car
      let bestDoorZ = this.spec.doors[0]
      let bestDist = Infinity
      for (const dz of this.spec.doors) {
        const dist = Math.abs(dz - p.localZ)
        if (dist < bestDist) {
          bestDist = dist
          bestDoorZ = dz
        }
      }
      p.role = 'alighting'
      p.boardingStep = 0
      p.localY = this.spec.floor
      p.root.position.y = p.localY
      p.setState('exit')
      this.alighting.push({ p, carIndex: p.carIndex, doorZ: bestDoorZ })
    }

    this.status = this.alighting.length > 0 ? 'alighting' : 'boarding'
  }

  private startBoarding(st: Platform) {
    this.boardingStarted = true
    const group = this.platformMgr.getStationGroup(st.index)
    if (!group) return

    const chosen = this.platformMgr.selectBoarders(st.index, 7)
    chosen.forEach((p, idx) => {
      const door = group.doors[p.doorIndex]
      if (!door) return
      p.role = 'boarding'
      p.boardingStep = 0
      p.rushing = idx === chosen.length - 1 && chosen.length >= 3
      p.setState(p.rushing ? 'run' : 'board')
      this.boarding.push({
        p,
        carIndex: door.carIndex,
        doorD: door.d,
        doorZ: door.doorZ,
        targetSlot: null,
      })
    })
  }

  private stepAlighting(dt: number, st: Platform, animate: boolean) {
    const side = st.side as 1 | -1
    const half = this.spec.width * 0.5

    for (let i = this.alighting.length - 1; i >= 0; i--) {
      const item = this.alighting[i]
      const { p, carIndex, doorZ } = item
      const speed = p.walkSpeed * 1.15

      if (p.boardingStep === 0) {
        // Walk to center aisle aligned with nearest door
        const tx = side * 0.15
        const tz = doorZ
        const dx = tx - p.localX
        const dz = tz - p.localZ
        const dist = Math.hypot(dx, dz)
        if (dist <= 0.16) {
          p.boardingStep = 1
        } else {
          const step = Math.min(dist, speed * dt)
          p.localX += (dx / dist) * step
          p.localZ += (dz / dist) * step
          p.targetYaw = Math.atan2(dx, dz)
          p.turnToward(p.targetYaw, dt, 9)
          p.root.position.set(p.localX, this.spec.floor, p.localZ)
        }
      } else {
        // Walk out through the open train door onto the platform
        const tx = side * (half + 0.45)
        const dx = tx - p.localX
        const dist = Math.abs(dx)
        if (dist <= 0.14) {
          // Crossed threshold! Transfer to platform
          this.trainMgr.removePassenger(p)
          p.root.removeFromParent()
          const centre = st.d + this.course.halfTrain - (carIndex + 0.5) * this.spec.length
          p.d = centre - doorZ
          p.x = side * (st.edge + 0.55)
          p.yaw = trackDirToWorldYaw(this.course, p.d, 0, side)
          p.targetYaw = p.yaw
          this.platformMgr.addAlightedPassenger(st.index, p)
          this.alighting.splice(i, 1)
          continue
        } else {
          const step = Math.min(dist, speed * dt)
          p.localX += Math.sign(dx) * step
          p.targetYaw = side > 0 ? Math.PI / 2 : -Math.PI / 2
          p.turnToward(p.targetYaw, dt, 10)
          p.root.position.set(p.localX, this.spec.floor, p.localZ)
        }
      }
      if (animate) p.anim.update(dt, true)
    }
  }

  private stepBoarding(dt: number, st: Platform, animate: boolean) {
    const side = st.side as 1 | -1
    const half = this.spec.width * 0.5

    for (let i = this.boarding.length - 1; i >= 0; i--) {
      const item = this.boarding[i]
      const { p, carIndex, doorD, doorZ } = item
      const speed = p.rushing ? p.walkSpeed * 1.55 : p.walkSpeed * 1.12

      if (p.boardingStep === 0) {
        // Walk/run on platform to doorway sill
        const targetX = side * (st.edge + 0.35)
        const dd = doorD - p.d
        const dl = targetX - p.x
        const dist = Math.hypot(dd, dl)
        if (dist <= 0.22) {
          // Step inside the train car!
          this.platformMgr.removePassenger(st.index, p)
          p.root.removeFromParent()
          p.carIndex = carIndex
          p.localX = side * (half - 0.28)
          p.localY = this.spec.floor
          p.localZ = doorZ
          p.yaw = side > 0 ? -Math.PI / 2 : Math.PI / 2
          p.targetYaw = p.yaw
          p.root.position.set(p.localX, p.localY, p.localZ)
          p.root.rotation.set(0, p.yaw, 0)
          this.train.cars[carIndex].add(p.root)
          item.targetSlot = this.trainMgr.findOpenSlot(carIndex, true)
          if (item.targetSlot) {
            item.targetSlot.occupant = p
          }
          p.boardingStep = 1
          p.setState('board')
        } else {
          const step = Math.min(dist, speed * dt)
          p.d += (dd / dist) * step
          p.x += (dl / dist) * step
          p.targetYaw = trackDirToWorldYaw(this.course, p.d, dd, dl)
          p.turnToward(p.targetYaw, dt, 9)
          this.platformMgr.placeOnPlatform(p)
        }
      } else {
        // Inside the car: walk to assigned seat or standing slot
        const slot = item.targetSlot
        if (!slot) {
          // Car full: release gracefully
          this.release(p)
          this.boarding.splice(i, 1)
          continue
        }
        const dx = slot.x - p.localX
        const dz = slot.z - p.localZ
        const dist = Math.hypot(dx, dz)
        if (dist <= 0.16) {
          this.trainMgr.assignToSlot(p, carIndex, slot, Math.random)
          this.boarding.splice(i, 1)
          continue
        } else {
          const step = Math.min(dist, p.walkSpeed * 1.1 * dt)
          p.localX += (dx / dist) * step
          p.localZ += (dz / dist) * step
          p.targetYaw = Math.atan2(dx, dz)
          p.turnToward(p.targetYaw, dt, 9)
          p.root.position.set(p.localX, this.spec.floor, p.localZ)
        }
      }
      if (animate) p.anim.update(dt, true)
    }
  }

  /** Safely resolve all in-flight transfers when doors close or train departs. */
  private finalizeTransfers() {
    const st = this.activeStation
    // Resolve boarding passengers
    for (const item of this.boarding) {
      const { p, carIndex, targetSlot } = item
      if (p.boardingStep === 0) {
        // Still on platform when doors closed: play cute 'missed train' reaction!
        p.role = 'platform_wait'
        p.rushing = false
        p.behaviorTimer = 3.2
        p.setState('missed')
        if (st) {
          const side = st.side as 1 | -1
          p.x = side * Math.max(Math.abs(p.x), st.edge + 0.95)
          p.targetYaw = trackDirToWorldYaw(this.course, p.d, 0, -side)
          p.yaw = p.targetYaw
          this.platformMgr.placeOnPlatform(p)
        }
      } else if (targetSlot) {
        // Already inside train: settle immediately into target seat/standing slot
        this.trainMgr.assignToSlot(p, carIndex, targetSlot, Math.random)
      } else {
        this.release(p)
      }
    }
    this.boarding.length = 0

    // Resolve alighting passengers
    for (const item of this.alighting) {
      const { p, carIndex, doorZ } = item
      if (p.boardingStep >= 1 && st) {
        // Already crossing threshold: complete step onto platform
        this.trainMgr.removePassenger(p)
        p.root.removeFromParent()
        const side = st.side as 1 | -1
        const centre = st.d + this.course.halfTrain - (carIndex + 0.5) * this.spec.length
        p.d = centre - doorZ
        p.x = side * (st.edge + 0.95)
        this.platformMgr.addAlightedPassenger(st.index, p)
      } else {
        // Still inside car: stay on train in an open slot
        const fallback = this.trainMgr.findOpenSlot(carIndex, false)
        if (fallback) {
          this.trainMgr.assignToSlot(p, carIndex, fallback, Math.random)
        } else {
          this.trainMgr.removePassenger(p)
          this.release(p)
        }
      }
    }
    this.alighting.length = 0
  }

  dispose() {
    this.finalizeTransfers()
  }
}
