import * as T from 'three'
import type { PassengerState } from './PassengerConfig.ts'
import type { BuiltCharacterRig } from './PassengerAssets.ts'

/**
 * Maps high-level passenger behavioral states to verified Kenney Mini Characters 1
 * AnimationClips, with lightweight procedural bone polish (head scan, phone gaze,
 * sleep nod, train sway) on top.
 */
const STATE_CLIP_MAP: Record<PassengerState, string[]> = {
  idle: ['idle', 'static'],
  walk: ['walk', 'idle'],
  run: ['sprint', 'walk'],
  sit: ['sit', 'idle'],
  stand: ['holding-right', 'holding-left', 'idle'],
  lookAround: ['idle', 'static'],
  phone: ['holding-right', 'interact-right', 'idle'],
  sleep: ['sit', 'crouch', 'idle'],
  board: ['walk', 'idle'],
  exit: ['walk', 'idle'],
  chat: ['emote-yes', 'interact-left', 'idle'],
  missed: ['emote-no', 'idle'],
}

export class PassengerAnimationController {
  private mixer: T.AnimationMixer
  private actions = new Map<string, T.AnimationAction>()
  private currentClip = ''
  private currentState: PassengerState = 'idle'
  private rig: BuiltCharacterRig
  private phaseOffset: number
  private clock = 0
  private holdStrapSide: 'left' | 'right'

  constructor(rig: BuiltCharacterRig, seed: number) {
    this.rig = rig
    this.mixer = new T.AnimationMixer(rig.model)
    this.phaseOffset = (seed % 100) * 0.063
    this.holdStrapSide = seed % 2 === 0 ? 'right' : 'left'
    for (const [name, clip] of rig.clips) {
      const action = this.mixer.clipAction(clip)
      this.actions.set(name, action)
    }
    this.playState('idle', true)
  }

  get state(): PassengerState {
    return this.currentState
  }

  playState(state: PassengerState, immediate = false, timeScale = 1) {
    this.currentState = state
    if (this.rig.phoneMesh) {
      this.rig.phoneMesh.visible = state === 'phone'
    }

    let candidates = STATE_CLIP_MAP[state]
    if (state === 'stand') {
      candidates = this.holdStrapSide === 'left'
        ? ['holding-left', 'idle']
        : ['holding-right', 'idle']
    }

    let chosenName = ''
    for (const name of candidates) {
      if (this.actions.has(name)) {
        chosenName = name
        break
      }
    }
    if (!chosenName) return

    const nextAction = this.actions.get(chosenName)!
    // Keep idle/seated/standing animations calm and natural rather than bouncy.
    const calmScale =
      state === 'sleep' ? 0.18 :
      state === 'sit' || state === 'idle' || state === 'lookAround' || state === 'stand' || state === 'phone' ? 0.40 :
      state === 'walk' ? 0.56 :
      state === 'chat' || state === 'missed' ? 0.50 :
      timeScale * 0.75
    nextAction.timeScale = calmScale

    if (chosenName === this.currentClip) return

    const prevAction = this.currentClip ? this.actions.get(this.currentClip) : undefined
    nextAction.reset()
    nextAction.play()
    if (!immediate && prevAction && prevAction !== nextAction) {
      prevAction.crossFadeTo(nextAction, 0.28, false)
    } else if (prevAction && prevAction !== nextAction) {
      prevAction.stop()
    }
    if (immediate) {
      nextAction.time = this.phaseOffset % Math.max(0.1, nextAction.getClip().duration)
    }
    this.currentClip = chosenName
  }

  update(dt: number, animate: boolean, swayZ = 0, swayX = 0) {
    if (!animate) return
    this.clock += dt
    this.mixer.update(dt)

    // Never use `+=` on skeleton bones (unkeyed bones would accumulate rotation every frame!).
    // Apply only tiny, bounded, non-accumulating posture offsets to the model root.
    const t = this.clock + this.phaseOffset
    if (this.currentState === 'stand') {
      this.rig.model.rotation.z = swayX * 0.22
      this.rig.model.rotation.x = swayZ * 0.18
    } else if (this.currentState === 'sleep') {
      this.rig.model.rotation.x = 0.08 + Math.sin(t * 0.7) * 0.03
      this.rig.model.rotation.z = Math.cos(t * 0.45) * 0.025
    } else {
      this.rig.model.rotation.x = 0
      this.rig.model.rotation.z = 0
    }
  }

  dispose() {
    this.mixer.stopAllAction()
    this.mixer.uncacheRoot(this.rig.model)
    this.actions.clear()
  }
}
