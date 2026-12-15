import * as T from 'three'
import type { Train } from '../train/index.ts'
import type { TrainSpec } from '../train/fleet.ts'
import { random } from '../scene/geometry.ts'
import {
  CROWD_PRESETS,
  DENSITY_MULTIPLIER,
  PASSENGER_LIMITS,
  type CrowdPreset,
  type PassengerDensity,
} from './PassengerConfig.ts'
import { pickArchetype } from './StationPassengerConfig.ts'
import type { PassengerCharacter } from './PassengerCharacter.ts'

export interface TrainSlot {
  index: number
  kind: 'seat' | 'stand'
  x: number
  y: number
  z: number
  yaw: number
  occupant: PassengerCharacter | null
}

/**
 * Manages seated and standing passengers inside the 10-car Seoul Metro Line 2 consist.
 * Passengers are parented directly to `train.cars[carIndex]` so they move with the
 * exact car pitch, roll, cant, and vibration without wall clipping.
 */
export class TrainPassengerManager {
  private train: Train
  private spec: TrainSpec
  private slotsByCar: TrainSlot[][] = []
  private passengers: PassengerCharacter[] = []
  private acquire: (archetype: ReturnType<typeof pickArchetype>, rng: () => number) => PassengerCharacter | null
  private release: (p: PassengerCharacter) => void

  constructor(
    train: Train,
    spec: TrainSpec,
    acquire: (archetype: ReturnType<typeof pickArchetype>, rng: () => number) => PassengerCharacter | null,
    release: (p: PassengerCharacter) => void
  ) {
    this.train = train
    this.spec = spec
    this.acquire = acquire
    this.release = release
    this.buildSlots()
  }

  get totalCount(): number {
    return this.passengers.length
  }

  get allPassengers(): readonly PassengerCharacter[] {
    return this.passengers
  }

  /** Compute exact seat and standing positions matching src/train/interior.ts. */
  private buildSlots() {
    const f = this.spec
    const half = f.width / 2
    const seatX = half - 0.45 // Centered cleanly on the green cushion in front of the backrest
    const seatY = f.floor + 0.46 // Rests directly on top of the 0.454m green seat cushion (zero sinking)
    const standY = f.floor
    const stripX = Math.min(0.571, half * 0.455)
    const railX = stripX - 0.054

    this.slotsByCar = []
    for (let carIdx = 0; carIdx < f.count; carIdx++) {
      const slots: TrainSlot[] = []
      let slotIdx = 0

      // 1. Bench seats between doors (3 bays x 2 sides = 6 bays per car)
      for (const s of [-1, 1]) {
        for (let i = 0; i < f.doors.length - 1; i++) {
          const a = f.doors[i] + f.doorWidth / 2 + 0.24
          const b = f.doors[i + 1] - f.doorWidth / 2 - 0.24
          const count = Math.max(1, Math.floor((b - a) / 0.56))
          const step = (b - a) / count
          for (let j = 0; j < count; j++) {
            const z = a + (j + 0.5) * step
            // Keep player's seated camera spot (z ≈ 0) and default interior vestibule (z > 5.4) clear
            if (Math.abs(z) < 0.35 || z > 5.4) continue
            slots.push({
              index: slotIdx++,
              kind: 'seat',
              x: s * seatX,
              y: seatY,
              z,
              yaw: s > 0 ? -Math.PI / 2 : Math.PI / 2,
              occupant: null,
            })
          }
        }
      }

      // 2. Standing slots under overhead straps (clear of doorways and center aisle)
      for (const s of [-1, 1]) {
        for (let i = 0; i < f.doors.length - 1; i++) {
          const mid = (f.doors[i] + f.doors[i + 1]) / 2
          for (const dz of [-0.95, 0.0, 0.95]) {
            const z = mid + dz
            // Keep the default interior passenger camera vestibule clear (z > 5.8)
            if (z > 5.8) continue
            slots.push({
              index: slotIdx++,
              kind: 'stand',
              x: s * (railX + 0.04),
              y: standY,
              z,
              yaw: s > 0 ? -Math.PI / 2 : Math.PI / 2,
              occupant: null,
            })
          }
        }
      }

      this.slotsByCar.push(slots)
    }
  }

  populate(
    stationName: string,
    activeCar: number,
    preset: CrowdPreset,
    density: PassengerDensity,
    enabled: boolean
  ) {
    this.clear()
    if (!enabled) return

    const crowd = CROWD_PRESETS.find(p => p.id === preset) ?? CROWD_PRESETS[1]
    const fill = Math.min(0.95, crowd.trainFill * DENSITY_MULTIPLIER[density])
    const rng = random(stationName.charCodeAt(0) * 73 + activeCar * 19 + 41)

    for (let carIdx = 0; carIdx < this.train.cars.length; carIdx++) {
      // Focus detail on the active interior car + adjacent cars + lead car
      const isPrimary = carIdx === activeCar || Math.abs(carIdx - activeCar) <= 1 || carIdx === 0
      const cap = isPrimary ? PASSENGER_LIMITS.maxPerActiveCar : PASSENGER_LIMITS.maxPerOtherCar
      const slots = this.slotsByCar[carIdx]
      const seatSlots = slots.filter(s => s.kind === 'seat')
      const standSlots = slots.filter(s => s.kind === 'stand')

      const targetSeats = Math.min(seatSlots.length, Math.round(seatSlots.length * fill * (isPrimary ? 0.72 : 0.35)))
      const targetStand = Math.min(
        standSlots.length,
        Math.max(0, Math.min(cap - targetSeats, Math.round(standSlots.length * fill * (isPrimary ? 0.55 : 0.2))))
      )

      // Shuffle seat slots deterministically
      const shuffledSeats = [...seatSlots].sort(() => rng() - 0.5)
      for (let i = 0; i < targetSeats; i++) {
        const slot = shuffledSeats[i]
        const arch = pickArchetype(stationName, rng)
        const p = this.acquire(arch, rng)
        if (!p) return
        this.assignToSlot(p, carIdx, slot, rng)
      }

      const shuffledStand = [...standSlots].sort(() => rng() - 0.5)
      for (let i = 0; i < targetStand; i++) {
        const slot = shuffledStand[i]
        const arch = pickArchetype(stationName, rng)
        const p = this.acquire(arch, rng)
        if (!p) return
        this.assignToSlot(p, carIdx, slot, rng)
      }

      // Add 1~2 slow, natural aisle walkers in primary cars so the interior feels alive
      if (isPrimary) {
        const walkerCount = Math.min(2, Math.max(1, Math.round(fill * 2.2)))
        for (let w = 0; w < walkerCount; w++) {
          const arch = pickArchetype(stationName, rng)
          const p = this.acquire(arch, rng)
          if (!p) return
          p.carIndex = carIdx
          p.seatSlotIndex = -1
          p.role = 'train_walk'
          p.localX = (w % 2 === 0 ? -0.08 : 0.08)
          p.localY = this.spec.floor
          p.localZ = w === 0 ? -3.6 + rng() * 2.2 : 1.2 + rng() * 2.4
          p.targetLocalX = p.localX
          p.targetLocalZ = w === 0 ? 3.8 : -4.8
          p.yaw = p.targetLocalZ > p.localZ ? 0 : Math.PI
          p.targetYaw = p.yaw
          p.behaviorTimer = 1.5 + rng() * 3.5
          p.baseState = 'walk'
          p.setState('walk', true)
          p.root.position.set(p.localX, p.localY, p.localZ)
          p.root.rotation.set(0, p.yaw, 0)
          p.root.visible = true
          this.train.cars[carIdx].add(p.root)
          this.passengers.push(p)
        }
      }
    }
  }

  assignToSlot(p: PassengerCharacter, carIdx: number, slot: TrainSlot, rng: () => number) {
    slot.occupant = p
    p.carIndex = carIdx
    p.seatSlotIndex = slot.index
    p.localX = slot.x
    p.localY = slot.y
    p.localZ = slot.z
    p.yaw = slot.yaw + (rng() - 0.5) * 0.25
    p.targetYaw = p.yaw
    p.behaviorTimer = 4 + rng() * 8

    if (slot.kind === 'seat') {
      p.role = 'train_seat'
      const roll = rng()
      if (roll < 0.22) {
        p.baseState = 'sleep'
        p.setState('sleep', true)
      } else if (roll < 0.62) {
        p.baseState = 'phone'
        p.setState('sit', true)
        if (p.rig.phoneMesh) p.rig.phoneMesh.visible = true
      } else {
        p.baseState = 'sit'
        p.setState('sit', true)
      }
    } else {
      p.role = 'train_stand'
      const roll = rng()
      p.baseState = roll < 0.42 ? 'phone' : 'stand'
      p.setState(p.baseState, true)
    }

    p.root.position.set(p.localX, p.localY, p.localZ)
    p.root.rotation.set(0, p.yaw, 0)
    p.root.visible = true
    this.train.cars[carIdx].add(p.root)
    if (!this.passengers.includes(p)) {
      this.passengers.push(p)
    }
  }

  findOpenSlot(carIdx: number, preferSeat = true): TrainSlot | null {
    const slots = this.slotsByCar[carIdx]
    if (!slots) return null
    const freeSeats = slots.filter(s => s.kind === 'seat' && !s.occupant)
    const freeStand = slots.filter(s => s.kind === 'stand' && !s.occupant)
    if (preferSeat && freeSeats.length > 0) {
      return freeSeats[Math.floor(Math.random() * freeSeats.length)]
    }
    if (freeStand.length > 0) {
      return freeStand[Math.floor(Math.random() * freeStand.length)]
    }
    if (freeSeats.length > 0) {
      return freeSeats[Math.floor(Math.random() * freeSeats.length)]
    }
    return null
  }

  /** Select seated/standing passengers in the train to alight at the current stop. */
  selectAlighters(maxCount: number, activeCar: number): PassengerCharacter[] {
    const candidates = this.passengers.filter(
      p => (p.role === 'train_seat' || p.role === 'train_stand') &&
        (p.carIndex === activeCar || Math.abs(p.carIndex - activeCar) <= 2)
    )
    const chosen: PassengerCharacter[] = []
    for (let i = 0; i < candidates.length && chosen.length < maxCount; i++) {
      const p = candidates[i]
      // Free their seat/standing slot immediately so boarding passengers can claim it later
      const slot = this.slotsByCar[p.carIndex]?.[p.seatSlotIndex]
      if (slot && slot.occupant === p) slot.occupant = null
      p.seatSlotIndex = -1
      chosen.push(p)
    }
    return chosen
  }

  removePassenger(p: PassengerCharacter) {
    const slot = this.slotsByCar[p.carIndex]?.[p.seatSlotIndex]
    if (slot && slot.occupant === p) slot.occupant = null
    const idx = this.passengers.indexOf(p)
    if (idx >= 0) this.passengers.splice(idx, 1)
  }

  update(
    dt: number,
    cameraPos: T.Vector3,
    trainSpeed: number,
    trainAccel: number,
    elapsed: number,
    animate: boolean
  ) {
    // Very subtle train motion sway for standing passengers
    const moving = Math.min(1, trainSpeed * 0.12)
    const swayX = Math.max(-0.06, Math.min(0.06, Math.sin(elapsed * 1.6) * 0.03 * moving))
    const swayZ = Math.max(-0.08, Math.min(0.08, -trainAccel * 0.04))

    const worldPos = new T.Vector3()
    for (const p of this.passengers) {
      if (p.role !== 'train_seat' && p.role !== 'train_stand' && p.role !== 'train_walk') continue

      p.root.getWorldPosition(worldPos)
      const dist = worldPos.distanceTo(cameraPos)
      if (dist > PASSENGER_LIMITS.cullDist) {
        p.root.visible = false
        continue
      }
      p.root.visible = true

      if (p.role === 'train_walk') {
        const dx = p.targetLocalX - p.localX
        const dz = p.targetLocalZ - p.localZ
        const rem = Math.hypot(dx, dz)
        if (rem > 0.16) {
          // Gentle, unhurried walking pace down the train aisle
          const step = Math.min(rem, 0.56 * dt)
          p.localX += (dx / rem) * step
          p.localZ += (dz / rem) * step
          p.targetYaw = Math.atan2(dx, dz)
          p.turnToward(p.targetYaw, dt, 4.5)
          p.root.position.set(p.localX, this.spec.floor, p.localZ)
          if (p.anim.state !== 'walk') p.setState('walk')
        } else {
          if (p.anim.state === 'walk') p.setState('lookAround')
          p.behaviorTimer -= dt
          if (p.behaviorTimer <= 0) {
            p.behaviorTimer = 3.5 + ((p.id * 11) % 4)
            // Pick a new calm waypoint along the open aisle (staying clear of front cab & rear camera)
            const goingForward = p.localZ > 0
            p.targetLocalZ = goingForward
              ? -5.6 + ((p.id * 7) % 3) * 0.9
              : 2.8 + ((p.id * 5) % 3) * 0.7
            p.targetLocalX = p.localX >= 0 ? -0.09 : 0.09
          }
        }
      }

      if (animate && dist < PASSENGER_LIMITS.farAnimDist) {
        if (dist < PASSENGER_LIMITS.nearAnimDist) {
          p.anim.update(dt, true, swayZ, swayX)
        } else {
          p.animAccumulator += dt
          if (p.animAccumulator >= 1 / 15) {
            p.anim.update(p.animAccumulator, true, swayZ, swayX)
            p.animAccumulator = 0
          }
        }
      }
    }
  }

  clear() {
    for (const slots of this.slotsByCar) {
      for (const s of slots) s.occupant = null
    }
    for (const p of this.passengers) {
      this.release(p)
    }
    this.passengers.length = 0
  }

  dispose() {
    this.clear()
  }
}
