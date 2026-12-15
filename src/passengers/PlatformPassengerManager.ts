import * as T from 'three'
import type { Course, Platform } from '../course.ts'
import { clamp } from '../lines.ts'
import { gapAt, isIsland } from '../scene/way.ts'
import { random } from '../scene/geometry.ts'
import {
  ARCHETYPES,
  PASSENGER_LIMITS,
  type CrowdPreset,
  type PassengerDensity,
  type PassengerState,
} from './PassengerConfig.ts'
import { computeTargetPlatformCount, pickArchetype } from './StationPassengerConfig.ts'
import type { PassengerCharacter } from './PassengerCharacter.ts'

export interface PlatformDoorSpot {
  d: number
  carIndex: number
  doorIndex: number
  doorZ: number
}

interface StationSlotGroup {
  st: Platform
  passengers: PassengerCharacter[]
  doors: PlatformDoorSpot[]
  floor: number
  edgeX: number
  minLat: number
  maxLat: number
  side: 1 | -1
}

function trackDirToWorldYaw(course: Course, d: number, dd: number, dl: number): number {
  const f = course.frame(d)
  const wx = dd * f.dx - dl * f.dz
  const wz = dd * f.dz + dl * f.dx
  return Math.atan2(wx, wz)
}

export class PlatformPassengerManager {
  private groups = new Map<number, StationSlotGroup>()
  private course: Course
  private scene: T.Scene
  private acquire: (archetype: ReturnType<typeof pickArchetype>, rng: () => number) => PassengerCharacter | null
  private release: (p: PassengerCharacter) => void

  constructor(
    course: Course,
    scene: T.Scene,
    acquire: (archetype: ReturnType<typeof pickArchetype>, rng: () => number) => PassengerCharacter | null,
    release: (p: PassengerCharacter) => void
  ) {
    this.course = course
    this.scene = scene
    this.acquire = acquire
    this.release = release
  }

  get totalCount(): number {
    let n = 0
    for (const g of this.groups.values()) n += g.passengers.length
    return n
  }

  getStationGroup(stationIndex: number): StationSlotGroup | undefined {
    return this.groups.get(stationIndex)
  }

  /** Ensure platform passengers exist for loaded stations and release unloaded ones. */
  syncStations(
    activeStationIndices: Set<number>,
    preset: CrowdPreset,
    density: PassengerDensity,
    enabled: boolean
  ) {
    for (const [idx, group] of this.groups) {
      if (!enabled || !activeStationIndices.has(idx)) {
        for (const p of group.passengers) this.release(p)
        this.groups.delete(idx)
      }
    }
    if (!enabled) return

    for (const idx of activeStationIndices) {
      if (this.groups.has(idx)) continue
      const st = this.course.stations[idx]
      if (!st) continue
      this.populateStation(st, preset, density)
    }
  }

  rebuildAll(preset: CrowdPreset, density: PassengerDensity, enabled: boolean) {
    const indices = new Set(this.groups.keys())
    for (const group of this.groups.values()) {
      for (const p of group.passengers) this.release(p)
    }
    this.groups.clear()
    if (!enabled) return
    for (const idx of indices) {
      const st = this.course.stations[idx]
      if (st) this.populateStation(st, preset, density)
    }
  }

  private populateStation(st: Platform, preset: CrowdPreset, density: PassengerDensity) {
    const t = this.course.line.train
    const floor = t.floor - 0.026
    const side = st.side as 1 | -1
    const gap = gapAt(this.course, st.d)
    const edge = st.edge
    const island = isIsland(this.course, st)
    const outer = edge + clamp(st.width || 5.3, 4.1, 7.7)

    // Safe walkable platform lateral band (behind yellow safety line, clear of columns/walls)
    let minLat: number
    let maxLat: number
    if (side > 0) {
      minLat = edge + 0.92
      maxLat = island
        ? Math.max(minLat + 1.2, gap - edge - 1.05)
        : Math.max(minLat + 1.2, outer - 0.95)
    } else {
      maxLat = -edge - 0.92
      minLat = island
        ? Math.min(maxLat - 1.2, gap + edge + 1.05)
        : Math.min(maxLat - 1.2, -outer + 0.95)
    }

    const doors: PlatformDoorSpot[] = []
    for (let carIndex = 0; carIndex < t.count; carIndex++) {
      const centre = st.d + this.course.halfTrain - (carIndex + 0.5) * t.length
      for (let doorIndex = 0; doorIndex < t.doors.length; doorIndex++) {
        const doorZ = t.doors[doorIndex]
        doors.push({ d: centre - doorZ, carIndex, doorIndex, doorZ })
      }
    }

    const rng = random(st.i * 97 + st.index * 31 + 17)
    const targetCount = computeTargetPlatformCount(st.stop.name, preset, density, rng)
    const group: StationSlotGroup = {
      st,
      passengers: [],
      doors,
      floor,
      edgeX: edge * side,
      minLat,
      maxLat,
      side,
    }

    const placed: { d: number; x: number }[] = []
    const isClear = (d: number, x: number, pad = PASSENGER_LIMITS.minSpacing) =>
      placed.every(pt => Math.hypot(pt.d - d, pt.x - x) >= pad)

    // 1. Place a few bench sitters on actual Station.furniture() bench positions!
    const colX = side * (edge + (island ? 2.5 : 2.35))
    const benchX = colX + side * 0.22
    const pillarCount = Math.floor((st.half - 3) / 6.2)
    const pillarStart = st.d - pillarCount * 6.2
    const stairsD = st.d - 9.5
    const benchSpots: { d: number; x: number }[] = []
    for (let i = 0; i < pillarCount * 2 + 1; i++) {
      const pd = pillarStart + i * 6.2
      const nearStair = pd > stairsD - 1.5 && pd < stairsD + 10.4
      if (nearStair) continue
      if (i % 3 === 1 && i < pillarCount * 2 - 1) {
        for (const off of [-0.65, 0.0, 0.65]) {
          benchSpots.push({ d: pd + 3.1 + off, x: benchX })
        }
      }
    }

    const maxBenchSitters = Math.min(benchSpots.length, Math.max(1, Math.floor(targetCount * 0.14)))
    for (let b = 0; b < maxBenchSitters && group.passengers.length < targetCount; b++) {
      const spot = benchSpots[Math.floor(rng() * benchSpots.length)]
      if (!isClear(spot.d, spot.x, 0.58)) continue
      const arch = pickArchetype(st.stop.name, rng)
      const p = this.acquire(arch, rng)
      if (!p) break
      p.stationIndex = st.index
      p.role = 'platform_bench'
      p.d = spot.d
      p.x = spot.x
      p.floorY = floor + 0.48
      p.yaw = trackDirToWorldYaw(this.course, p.d, 0, -side)
      p.targetYaw = p.yaw
      p.baseState = rng() < 0.45 ? 'phone' : 'sit'
      p.setState(p.baseState === 'phone' ? 'sit' : 'sit', true)
      if (p.rig.phoneMesh) p.rig.phoneMesh.visible = p.baseState === 'phone'
      this.placeOnPlatform(p)
      this.scene.add(p.root)
      group.passengers.push(p)
      placed.push({ d: p.d, x: p.x })
    }

    // 2. Place queueing, strolling, chatting, and child+guardian passengers!
    let safetyCounter = 0
    while (group.passengers.length < targetCount && safetyCounter < targetCount * 6) {
      safetyCounter++
      const arch = pickArchetype(st.stop.name, rng)
      const doorIdx = Math.floor(rng() * doors.length)
      const door = doors[doorIdx]

      // 65% queue neatly near door lines behind yellow tactile strip; 35% wait/stroll/chat in concourse
      const queueNearDoor = rng() < 0.66
      let d: number
      let x: number
      if (queueNearDoor) {
        const queueSide = rng() < 0.5 ? -1 : 1
        d = door.d + queueSide * (0.72 + rng() * 0.85)
        const depth = 0.95 + rng() * 1.15
        x = side > 0
          ? clamp(edge + depth, minLat, maxLat)
          : clamp(-edge - depth, minLat, maxLat)
      } else {
        d = st.d + (rng() * 2 - 1) * (st.half - 4.5)
        x = minLat + rng() * (maxLat - minLat)
      }

      if (!isClear(d, x)) continue
      const p = this.acquire(arch, rng)
      if (!p) break

      p.stationIndex = st.index
      p.doorIndex = doorIdx
      p.d = d
      p.x = x
      p.floorY = floor
      p.targetD = d
      p.targetX = x
      p.behaviorTimer = 2.5 + rng() * 6.5

      const spec = ARCHETYPES[arch]
      if (!queueNearDoor && rng() < 0.35) {
        p.role = 'platform_stroll'
        p.targetD = clamp(d + (rng() * 2 - 1) * 5.5, st.d - st.half + 5, st.d + st.half - 5)
        p.targetX = x
        p.baseState = 'walk'
      } else {
        p.role = 'platform_wait'
        const roll = rng()
        if (roll < spec.phoneChance) p.baseState = 'phone'
        else if (roll < spec.phoneChance + 0.25) p.baseState = 'lookAround'
        else p.baseState = 'idle'
      }

      p.yaw = trackDirToWorldYaw(this.course, p.d, 0, -side) + (rng() - 0.5) * 0.4
      p.targetYaw = p.yaw
      p.setState(p.baseState, true)
      this.placeOnPlatform(p)
      this.scene.add(p.root)
      group.passengers.push(p)
      placed.push({ d, x })

      // If this passenger is a child, spawn a guardian right beside them!
      if (arch === 'child' && group.passengers.length < targetCount) {
        const gd = d + 0.52
        const gx = clamp(x + side * 0.15, minLat, maxLat)
        if (isClear(gd, gx, 0.48)) {
          const guardian = this.acquire(rng() < 0.5 ? 'casual' : 'office_female', rng)
          if (guardian) {
            guardian.stationIndex = st.index
            guardian.doorIndex = doorIdx
            guardian.role = 'platform_wait'
            guardian.d = gd
            guardian.x = gx
            guardian.floorY = floor
            guardian.yaw = trackDirToWorldYaw(this.course, gd, 0, -side)
            guardian.targetYaw = guardian.yaw
            guardian.baseState = 'lookAround'
            guardian.setState('lookAround', true)
            this.placeOnPlatform(guardian)
            this.scene.add(guardian.root)
            group.passengers.push(guardian)
            placed.push({ d: gd, x: gx })
          }
        }
      }

      // Occasionally place a chatting friend pair
      if (queueNearDoor && rng() < 0.12 && group.passengers.length < targetCount) {
        const fd = d + 0.62
        const fx = x
        if (isClear(fd, fx, 0.55)) {
          const friend = this.acquire(pickArchetype(st.stop.name, rng), rng)
          if (friend) {
            p.role = 'platform_chat'
            p.baseState = 'chat'
            p.yaw = trackDirToWorldYaw(this.course, p.d, 1, 0)
            p.targetYaw = p.yaw
            p.setState('chat', true)
            p.root.rotation.y = p.yaw

            friend.stationIndex = st.index
            friend.doorIndex = doorIdx
            friend.role = 'platform_chat'
            friend.d = fd
            friend.x = fx
            friend.floorY = floor
            friend.yaw = trackDirToWorldYaw(this.course, fd, -1, 0)
            friend.targetYaw = friend.yaw
            friend.baseState = 'chat'
            friend.setState('chat', true)
            this.placeOnPlatform(friend)
            this.scene.add(friend.root)
            group.passengers.push(friend)
            placed.push({ d: fd, x: fx })
          }
        }
      }
    }

    this.groups.set(st.index, group)
  }

  placeOnPlatform(p: PassengerCharacter) {
    const pos = this.course.place(p.d, p.x, p.floorY)
    p.root.position.set(pos.x, pos.y, pos.z)
    p.root.rotation.set(0, p.yaw, 0)
  }

  /** Pick waiting passengers near the platform doors to board the stopped train. */
  selectBoarders(stationIndex: number, maxBoarders: number): PassengerCharacter[] {
    const group = this.groups.get(stationIndex)
    if (!group) return []
    const candidates = group.passengers.filter(
      p => p.role === 'platform_wait' || p.role === 'platform_chat' || p.role === 'platform_stroll'
    )
    const chosen: PassengerCharacter[] = []
    for (let i = 0; i < candidates.length && chosen.length < maxBoarders; i++) {
      const p = candidates[i]
      // Find nearest door spot
      let bestIdx = 0
      let bestDist = Infinity
      for (let j = 0; j < group.doors.length; j++) {
        const dist = Math.abs(group.doors[j].d - p.d)
        if (dist < bestDist) {
          bestDist = dist
          bestIdx = j
        }
      }
      if (bestDist < 5.5) {
        p.doorIndex = bestIdx
        chosen.push(p)
      }
    }
    return chosen
  }

  /** Remove a passenger from platform list (e.g., after completing boarding into train). */
  removePassenger(stationIndex: number, p: PassengerCharacter) {
    const group = this.groups.get(stationIndex)
    if (!group) return
    const idx = group.passengers.indexOf(p)
    if (idx >= 0) group.passengers.splice(idx, 1)
  }

  /** Register a newly alighted passenger on the platform so they walk away naturally. */
  addAlightedPassenger(stationIndex: number, p: PassengerCharacter) {
    const group = this.groups.get(stationIndex)
    if (!group) {
      this.release(p)
      return
    }
    p.stationIndex = stationIndex
    p.role = 'platform_stroll'
    p.floorY = group.floor
    const walkAwayX = group.side > 0
      ? clamp(p.x + 1.4, group.minLat, group.maxLat)
      : clamp(p.x - 1.4, group.minLat, group.maxLat)
    p.targetX = walkAwayX
    p.targetD = clamp(
      p.d + (p.id % 2 === 0 ? 4.5 : -4.5),
      group.st.d - group.st.half + 4,
      group.st.d + group.st.half - 4
    )
    p.baseState = 'walk'
    p.setState('walk')
    this.placeOnPlatform(p)
    if (!p.root.parent) this.scene.add(p.root)
    group.passengers.push(p)
  }

  update(
    dt: number,
    cameraPos: T.Vector3,
    trainPosD: number,
    trainSpeed: number,
    targetStationIndex: number,
    animate: boolean
  ) {
    for (const group of this.groups.values()) {
      const trainApproaching =
        group.st.index === targetStationIndex &&
        trainSpeed > 0.4 &&
        Math.abs(group.st.d - trainPosD) < 165

      for (const p of group.passengers) {
        if (p.role === 'boarding' || p.role === 'alighting') continue

        const dist = p.root.position.distanceTo(cameraPos)
        if (dist > PASSENGER_LIMITS.cullDist) {
          p.root.visible = false
          continue
        }
        p.root.visible = true

        // Pre-arrival anticipation: waiting passengers turn toward incoming train!
        if (trainApproaching && (p.role === 'platform_wait' || p.role === 'platform_stroll')) {
          p.targetYaw = trackDirToWorldYaw(this.course, p.d, -1, -group.side * 0.45)
          p.turnToward(p.targetYaw, dt, 4.5)
          if (p.anim.state === 'walk') p.setState('lookAround')
        } else if (p.role === 'platform_stroll') {
          const dd = p.targetD - p.d
          const dl = p.targetX - p.x
          const rem = Math.hypot(dd, dl)
          if (rem > 0.18) {
            const step = Math.min(rem, p.walkSpeed * dt)
            p.d += (dd / rem) * step
            p.x += (dl / rem) * step
            p.targetYaw = trackDirToWorldYaw(this.course, p.d, dd, dl)
            p.turnToward(p.targetYaw, dt, 7)
            this.placeOnPlatform(p)
            if (p.anim.state !== 'walk') p.setState('walk')
          } else {
            p.behaviorTimer -= dt
            if (p.anim.state === 'walk') {
              p.setState(p.id % 3 === 0 ? 'phone' : 'lookAround')
            }
            p.targetYaw = trackDirToWorldYaw(this.course, p.d, 0, -group.side)
            p.turnToward(p.targetYaw, dt, 4)
            if (p.behaviorTimer <= 0) {
              p.behaviorTimer = 4 + ((p.id * 13) % 7)
              const delta = (p.id % 2 === 0 ? 1 : -1) * 3.8
              p.targetD = clamp(p.d + delta, group.st.d - group.st.half + 5, group.st.d + group.st.half - 5)
            }
          }
        } else if (p.role === 'platform_wait') {
          p.behaviorTimer -= dt
          if (p.behaviorTimer <= 0) {
            p.behaviorTimer = 5 + ((p.id * 7) % 8)
            const states: PassengerState[] = ['idle', 'phone', 'lookAround']
            const next = states[(Math.floor(p.behaviorTimer) + p.id) % states.length]
            p.setState(next)
          }
          p.turnToward(p.targetYaw, dt, 4)
        } else if (p.role === 'platform_bench') {
          p.turnToward(p.targetYaw, dt, 3)
        }

        // Distance-based animation throttling for smooth M4 performance
        if (animate && dist < PASSENGER_LIMITS.farAnimDist) {
          if (dist < PASSENGER_LIMITS.nearAnimDist) {
            p.anim.update(dt, true)
          } else {
            p.animAccumulator += dt
            if (p.animAccumulator >= 1 / 15) {
              p.anim.update(p.animAccumulator, true)
              p.animAccumulator = 0
            }
          }
        }
      }
    }
  }

  dispose() {
    for (const group of this.groups.values()) {
      for (const p of group.passengers) this.release(p)
    }
    this.groups.clear()
  }
}
