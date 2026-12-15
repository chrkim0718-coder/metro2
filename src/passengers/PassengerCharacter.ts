import * as T from 'three'
import {
  ARCHETYPES,
  type ArchetypeId,
  type PassengerState,
} from './PassengerConfig.ts'
import type { BuiltCharacterRig, PassengerAssetLibrary } from './PassengerAssets.ts'
import { PassengerAnimationController } from './PassengerAnimationController.ts'

export type PassengerRole =
  | 'platform_wait'
  | 'platform_bench'
  | 'platform_stroll'
  | 'platform_chat'
  | 'boarding'
  | 'alighting'
  | 'train_seat'
  | 'train_stand'
  | 'train_walk'

const ACCENT_PALETTE = [
  0x2b3a4a, 0x3b4e3f, 0x6b3a3a, 0x4b425c, 0x262a30,
  0x8a6440, 0x2d5a7b, 0x7c4855, 0x4e5d52, 0xb08b55,
]

export class PassengerCharacter {
  readonly id: number
  readonly archetype: ArchetypeId
  readonly root: T.Group
  readonly rig: BuiltCharacterRig
  readonly anim: PassengerAnimationController
  readonly walkSpeed: number
  readonly scaleY: number

  role: PassengerRole = 'platform_wait'
  active = false
  stationIndex = -1
  carIndex = -1
  doorIndex = -1
  seatSlotIndex = -1

  // Platform local track coordinates (d = along track, x = lateral from track 0, y = platform floor)
  d = 0
  x = 0
  floorY = 0
  targetD = 0
  targetX = 0
  yaw = 0
  targetYaw = 0

  // Train local coordinates (inside train.cars[carIndex])
  localX = 0
  localY = 0
  localZ = 0
  targetLocalX = 0
  targetLocalZ = 0

  // Boarding/alighting sub-phase & timers
  boardingStep = 0
  rushing = false
  behaviorTimer = 0
  animAccumulator = 0
  baseState: PassengerState = 'idle'

  private constructor(
    id: number,
    archetype: ArchetypeId,
    rig: BuiltCharacterRig,
    walkSpeed: number,
    scaleY: number
  ) {
    this.id = id
    this.archetype = archetype
    this.rig = rig
    this.root = rig.root
    this.anim = new PassengerAnimationController(rig, id * 17 + 3)
    this.walkSpeed = walkSpeed
    this.scaleY = scaleY
  }

  static spawn(
    id: number,
    archetype: ArchetypeId,
    assets: PassengerAssetLibrary,
    rng: () => number
  ): PassengerCharacter | null {
    const spec = ARCHETYPES[archetype]
    const modelId = spec.models[Math.floor(rng() * spec.models.length)]
    const scaleY = spec.scaleRange[0] + rng() * (spec.scaleRange[1] - spec.scaleRange[0])
    const scaleXZ = spec.widthScaleRange[0] + rng() * (spec.widthScaleRange[1] - spec.widthScaleRange[0])
    const tint = spec.tints[Math.floor(rng() * spec.tints.length)]
    const accent = ACCENT_PALETTE[Math.floor(rng() * ACCENT_PALETTE.length)]

    const rig = assets.createCharacter(modelId, tint, scaleY, scaleXZ, {
      backpack: rng() < spec.backpackChance,
      briefcase: rng() < spec.briefcaseChance,
      suitcase: rng() < spec.suitcaseChance,
      glasses: rng() < spec.glassesChance,
      hat: rng() < spec.hatChance,
      scarf: rng() < spec.scarfChance,
      phone: false,
      accentColor: accent,
    })
    if (!rig) return null

    const walkSpeed = spec.walkSpeed[0] + rng() * (spec.walkSpeed[1] - spec.walkSpeed[0])
    return new PassengerCharacter(id, archetype, rig, walkSpeed, scaleY)
  }

  setState(state: PassengerState, immediate = false) {
    const speedScale = state === 'walk' || state === 'board' || state === 'exit'
      ? this.walkSpeed / 1.15
      : state === 'run'
        ? 1.25
        : 1.0
    this.anim.playState(state, immediate, speedScale)
  }

  /** Smoothly turn toward targetYaw using shortest angular path. */
  turnToward(target: number, dt: number, rate = 7) {
    let diff = target - this.yaw
    while (diff > Math.PI) diff -= Math.PI * 2
    while (diff < -Math.PI) diff += Math.PI * 2
    this.yaw += diff * Math.min(1, dt * rate)
    this.root.rotation.y = this.yaw
  }

  detach() {
    this.active = false
    this.stationIndex = -1
    this.carIndex = -1
    this.doorIndex = -1
    this.seatSlotIndex = -1
    this.boardingStep = 0
    this.rushing = false
    this.root.visible = false
    this.root.removeFromParent()
  }

  dispose() {
    this.detach()
    this.anim.dispose()
  }
}
