import * as T from 'three'
import type { Course } from '../course.ts'
import type { Simulation } from '../simulation.ts'
import type { Train } from '../train/index.ts'
import {
  PASSENGER_LIMITS,
  type ArchetypeId,
  type CrowdPreset,
  type PassengerDensity,
} from './PassengerConfig.ts'
import { PassengerAssetLibrary } from './PassengerAssets.ts'
import { PassengerCharacter } from './PassengerCharacter.ts'
import { PlatformPassengerManager } from './PlatformPassengerManager.ts'
import { TrainPassengerManager } from './TrainPassengerManager.ts'
import { PassengerBoardingController, type BoardingStatus } from './PassengerBoardingController.ts'

export interface PassengerStats {
  ready: boolean
  enabled: boolean
  animate: boolean
  density: PassengerDensity
  crowdPreset: CrowdPreset
  totalCount: number
  platformCount: number
  trainCount: number
  boardingStatus: BoardingStatus
  transferCount: number
}

/**
 * Top-level facade for the Seoul Metro Line 2 Passenger System.
 * Manages Kenney Mini Characters (CC0) asset loading, object pooling,
 * platform crowds, train interior passengers, and door-synced boarding/alighting.
 */
export class PassengerManager {
  private assets = new PassengerAssetLibrary()
  private pool: PassengerCharacter[] = []
  private nextId = 1
  private platformMgr: PlatformPassengerManager
  private trainMgr: TrainPassengerManager
  private boardingCtrl: PassengerBoardingController

  private enabled = true
  private animate = true
  private density: PassengerDensity = 'normal'
  private crowdPreset: CrowdPreset = 'normal'
  private lastStationName = ''
  private initialized = false
  private disposed = false

  constructor(
    course: Course,
    scene: T.Scene,
    train: Train
  ) {
    const acquire = (archetype: ArchetypeId, rng: () => number): PassengerCharacter | null => {
      if (!this.assets.ready || this.disposed) return null
      // Reuse from Object Pool if matching archetype is available
      const poolIdx = this.pool.findIndex(p => !p.active && p.archetype === archetype)
      if (poolIdx >= 0) {
        const reused = this.pool[poolIdx]
        reused.active = true
        reused.root.visible = true
        return reused
      }
      if (this.pool.length >= PASSENGER_LIMITS.maxTotalPool) {
        // Fallback: recycle any inactive character
        const anyIdx = this.pool.findIndex(p => !p.active)
        if (anyIdx >= 0) {
          const reused = this.pool[anyIdx]
          reused.active = true
          reused.root.visible = true
          return reused
        }
        return null
      }
      const created = PassengerCharacter.spawn(this.nextId++, archetype, this.assets, rng)
      if (!created) return null
      created.active = true
      this.pool.push(created)
      return created
    }

    const release = (p: PassengerCharacter) => {
      p.detach()
    }

    this.platformMgr = new PlatformPassengerManager(course, scene, acquire, release)
    this.trainMgr = new TrainPassengerManager(train, course.line.train, acquire, release)
    this.boardingCtrl = new PassengerBoardingController(
      course,
      train,
      course.line.train,
      this.platformMgr,
      this.trainMgr,
      release
    )
  }

  async load(): Promise<void> {
    await this.assets.load()
  }

  get assetLibrary(): PassengerAssetLibrary {
    return this.assets
  }

  configure(opts: {
    enabled?: boolean
    animate?: boolean
    density?: PassengerDensity
    crowdPreset?: CrowdPreset
  }, activeCar: number) {
    let needsRebuild = false
    if (opts.enabled !== undefined && opts.enabled !== this.enabled) {
      this.enabled = opts.enabled
      needsRebuild = true
    }
    if (opts.animate !== undefined) {
      this.animate = opts.animate
    }
    if (opts.density !== undefined && opts.density !== this.density) {
      this.density = opts.density
      needsRebuild = true
    }
    if (opts.crowdPreset !== undefined && opts.crowdPreset !== this.crowdPreset) {
      this.crowdPreset = opts.crowdPreset
      needsRebuild = true
    }

    if (needsRebuild && this.assets.ready && this.initialized) {
      this.platformMgr.rebuildAll(this.crowdPreset, this.density, this.enabled)
      this.trainMgr.populate(this.lastStationName || '시청', activeCar, this.crowdPreset, this.density, this.enabled)
    }
  }

  update(
    dt: number,
    sim: Simulation,
    camera: T.Camera,
    activeCar: number,
    loadedStationIndices: Set<number>
  ) {
    if (!this.assets.ready || this.disposed) return

    if (!this.initialized) {
      this.initialized = true
      this.lastStationName = sim.current.stop.name
      this.trainMgr.populate(this.lastStationName, activeCar, this.crowdPreset, this.density, this.enabled)
    }

    this.platformMgr.syncStations(loadedStationIndices, this.crowdPreset, this.density, this.enabled)
    if (!this.enabled) return

    this.boardingCtrl.update(dt, sim, activeCar, this.animate)
    this.platformMgr.update(
      dt,
      camera.position,
      sim.position,
      sim.speed,
      sim.target.index,
      this.animate
    )
    this.trainMgr.update(
      dt,
      camera.position,
      sim.speed,
      sim.accel,
      sim.elapsed,
      this.animate
    )
  }

  getStats(): PassengerStats {
    const platformCount = this.platformMgr.totalCount
    const trainCount = this.trainMgr.totalCount
    return {
      ready: this.assets.ready,
      enabled: this.enabled,
      animate: this.animate,
      density: this.density,
      crowdPreset: this.crowdPreset,
      totalCount: platformCount + trainCount,
      platformCount,
      trainCount,
      boardingStatus: this.boardingCtrl.status,
      transferCount: this.boardingCtrl.activeTransferCount,
    }
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.boardingCtrl.dispose()
    this.platformMgr.dispose()
    this.trainMgr.dispose()
    for (const p of this.pool) p.dispose()
    this.pool.length = 0
    this.assets.dispose()
  }
}
