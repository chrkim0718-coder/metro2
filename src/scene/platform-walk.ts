import type {Course, Platform} from '../course.ts'
import {clamp} from '../lines.ts'
import type {Simulation} from '../simulation.ts'
import {gapAt, isIsland} from './way.ts'

export interface PlatformWalkState {
  stationIndex: number
  d: number
  x: number
  yaw: number
  pitch: number
  savedCar: number
  savedOffset: number
  savedSeat: number
  savedRotX: number
  savedRotY: number
}

export interface PlatformBounds {
  minD: number
  maxD: number
  minX: number
  maxX: number
  floorY: number
  eyeHeight: number
}

export interface DoorMatch {
  carIndex: number
  doorIndex: number
  doorZ: number
  doorD: number
  distance: number
}

/** True only when the train is completely stopped at a station with doors open. */
export function canUseDoors(sim: Pick<Simulation, 'phase' | 'doors' | 'speed'>): boolean {
  return (
    sim.speed < 0.05 &&
    sim.doors >= 0.7 &&
    (sim.phase === 'open' || sim.phase === 'opening' || sim.phase === 'end')
  )
}

/** Walkable longitudinal and lateral bounds on a station platform, preventing track falls and wall clipping. */
export function platformBounds(course: Course, st: Platform): PlatformBounds {
  const gap = gapAt(course, st.d)
  const edge = st.edge
  const island = isIsland(course, st)
  const outer = edge + clamp(st.width || 5.3, 4.1, 7.7)

  const minD = st.d - st.half + 1.2
  const maxD = st.d + st.half - 1.2
  let minX: number
  let maxX: number
  if (st.side > 0) {
    minX = edge + 0.48
    maxX = island
      ? Math.max(minX + 1.0, gap - edge - 0.48)
      : Math.max(minX + 1.0, outer - 0.55)
  } else {
    maxX = -edge - 0.48
    minX = island
      ? Math.min(maxX - 1.0, gap + edge + 0.48)
      : Math.min(maxX - 1.0, -outer + 0.55)
  }

  return {
    minD,
    maxD,
    minX,
    maxX,
    floorY: course.line.train.floor - 0.026,
    eyeHeight: 1.50,
  }
}

/** World longitudinal coordinate d of a specific car door along the course. */
export function trainDoorD(course: Course, simPosition: number, carIndex: number, doorZ: number): number {
  const carCenterD = simPosition + course.halfTrain - (carIndex + 0.5) * course.lengthOfCar
  return carCenterD - doorZ
}

/** Find the nearest door in the current car when standing inside the cabin. */
export function findNearbyCabinDoor(
  course: Course,
  simPosition: number,
  carIndex: number,
  localZ: number,
  maxDist = 1.85,
): DoorMatch | null {
  const doors = course.line.train.doors
  let best: DoorMatch | null = null
  for (let i = 0; i < doors.length; i++) {
    const doorZ = doors[i]
    const dist = Math.abs(localZ - doorZ)
    if (dist <= maxDist && (!best || dist < best.distance)) {
      best = {
        carIndex,
        doorIndex: i,
        doorZ,
        doorD: trainDoorD(course, simPosition, carIndex, doorZ),
        distance: dist,
      }
    }
  }
  return best
}

/** Compute the initial platform walk state when alighting through an open car door. */
export function createAlightState(
  course: Course,
  st: Platform,
  _simPosition: number,
  carIndex: number,
  door: DoorMatch,
  saved: { offset: number; seat: number; rotX: number; rotY: number },
): PlatformWalkState {
  const bounds = platformBounds(course, st)
  const targetX = clamp(st.side * (st.edge + 1.15), bounds.minX, bounds.maxX)
  const targetD = clamp(door.doorD, bounds.minD, bounds.maxD)
  // Face outward onto the platform when stepping off the train
  const outwardYaw = -st.side * (Math.PI / 2)
  return {
    stationIndex: st.index,
    d: targetD,
    x: targetX,
    yaw: outwardYaw,
    pitch: -0.04,
    savedCar: carIndex,
    savedOffset: saved.offset,
    savedSeat: saved.seat,
    savedRotX: saved.rotX,
    savedRotY: saved.rotY,
  }
}

/** Move the player on the platform in camera-relative forward/right meters, clamped safely inside platform bounds. */
export function stepPlatformWalk(
  course: Course,
  st: Platform,
  state: PlatformWalkState,
  moveForward: number,
  moveRight: number,
): void {
  const bounds = platformBounds(course, st)
  const cos = Math.cos(state.yaw)
  const sin = Math.sin(state.yaw)
  // In track-local (d, x) where yaw=0 faces +d and +yaw turns left (-x):
  // forward = (cos, -sin), right = (sin, cos)
  const dd = moveForward * cos + moveRight * sin
  const dx = -moveForward * sin + moveRight * cos
  state.d = clamp(state.d + dd, bounds.minD, bounds.maxD)
  state.x = clamp(state.x + dx, bounds.minX, bounds.maxX)
}

/** Find the nearest open train door from the player's current position on the platform. */
export function findNearbyPlatformDoor(
  course: Course,
  simPosition: number,
  st: Platform,
  d: number,
  x: number,
  maxLateral = 2.4,
  maxAlong = 1.85,
): DoorMatch | null {
  const distFromEdge = Math.abs(x - st.side * st.edge)
  if (distFromEdge > maxLateral) return null

  const train = course.line.train
  let best: DoorMatch | null = null
  for (let carIndex = 0; carIndex < train.count; carIndex++) {
    for (let doorIndex = 0; doorIndex < train.doors.length; doorIndex++) {
      const doorZ = train.doors[doorIndex]
      const doorD = trainDoorD(course, simPosition, carIndex, doorZ)
      const dist = Math.abs(d - doorD)
      if (dist <= maxAlong && (!best || dist < best.distance)) {
        best = { carIndex, doorIndex, doorZ, doorD, distance: dist }
      }
    }
  }
  return best
}
