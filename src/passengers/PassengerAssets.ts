import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js'
import { KENNEY_MODELS, type KenneyModelId } from './PassengerConfig.ts'

export interface ModelTemplate {
  id: KenneyModelId
  scene: T.Object3D
  clips: Map<string, T.AnimationClip>
}

export interface AccessoryOptions {
  backpack: boolean
  briefcase: boolean
  suitcase: boolean
  glasses: boolean
  hat: boolean
  scarf: boolean
  phone: boolean
  accentColor: number
}

export interface BuiltCharacterRig {
  root: T.Group
  model: T.Object3D
  clips: Map<string, T.AnimationClip>
  bones: {
    head?: T.Object3D
    torso?: T.Object3D
    armRight?: T.Object3D
    armLeft?: T.Object3D
  }
  phoneMesh?: T.Object3D
}

/**
 * Shared loader and geometry/material cache for Kenney Mini Characters 1 (CC0).
 * Models live in /models/passengers/*.glb with shared Textures/colormap.png.
 */
export class PassengerAssetLibrary {
  private loader = new GLTFLoader()
  private templates = new Map<KenneyModelId, ModelTemplate>()
  private glassesTemplate: T.Object3D | null = null
  private tintedMaterials = new Map<string, T.MeshStandardMaterial>()
  private accGeos: Record<string, T.BufferGeometry> = {}
  private accMats = new Map<string, T.MeshStandardMaterial>()
  private loadPromise: Promise<void> | null = null
  ready = false
  failed = false

  async load(): Promise<void> {
    if (this.ready) return
    if (this.loadPromise) return this.loadPromise
    this.loadPromise = this.doLoad()
    return this.loadPromise
  }

  private async doLoad(): Promise<void> {
    try {
      this.initAccessoryGeometries()
      const loads = KENNEY_MODELS.map(async id => {
        const gltf = await this.loader.loadAsync(`/models/passengers/${id}.glb`)
        const clips = new Map<string, T.AnimationClip>()
        for (const clip of gltf.animations) {
          clips.set(clip.name, clip)
        }
        gltf.scene.traverse(obj => {
          if (obj instanceof T.Mesh) {
            obj.castShadow = true
            obj.receiveShadow = true
            obj.frustumCulled = false
          }
        })
        this.templates.set(id, { id, scene: gltf.scene, clips })
      })
      const glassesLoad = this.loader
        .loadAsync('/models/passengers/aid-glasses.glb')
        .then(gltf => {
          this.glassesTemplate = gltf.scene
        })
        .catch(() => {
          this.glassesTemplate = null
        })
      await Promise.all([...loads, glassesLoad])
      this.ready = this.templates.size > 0
    } catch (err) {
      console.warn('[Passengers] Failed to load Kenney GLB assets:', err)
      this.failed = true
    }
  }

  private initAccessoryGeometries() {
    if (this.accGeos.backpack) return
    this.accGeos.backpack = new T.BoxGeometry(0.19, 0.22, 0.095)
    this.accGeos.backpackPocket = new T.BoxGeometry(0.14, 0.10, 0.03)
    this.accGeos.briefcase = new T.BoxGeometry(0.055, 0.16, 0.22)
    this.accGeos.suitcase = new T.BoxGeometry(0.18, 0.28, 0.12)
    this.accGeos.suitcaseHandle = new T.BoxGeometry(0.08, 0.14, 0.02)
    this.accGeos.hatCrown = new T.CylinderGeometry(0.125, 0.135, 0.085, 10)
    this.accGeos.hatBrim = new T.BoxGeometry(0.24, 0.018, 0.11)
    this.accGeos.scarf = new T.TorusGeometry(0.105, 0.032, 6, 12)
    this.accGeos.phone = new T.BoxGeometry(0.042, 0.075, 0.01)
    this.accGeos.phoneScreen = new T.PlaneGeometry(0.034, 0.062)
  }

  private getAccMat(key: string, color: number, roughness = 0.72, emissive = 0x000000): T.MeshStandardMaterial {
    const id = `${key}_${color.toString(16)}_${emissive.toString(16)}`
    let mat = this.accMats.get(id)
    if (!mat) {
      mat = new T.MeshStandardMaterial({
        color,
        roughness,
        metalness: key === 'handle' ? 0.45 : 0.08,
        emissive,
        emissiveIntensity: emissive ? 0.65 : 0,
      })
      this.accMats.set(id, mat)
    }
    return mat
  }

  private getTintedMaterial(base: T.MeshStandardMaterial, tintHex: number): T.MeshStandardMaterial {
    if (tintHex === 0xffffff) return base
    const key = `${base.uuid}_${tintHex.toString(16)}`
    let mat = this.tintedMaterials.get(key)
    if (!mat) {
      mat = base.clone()
      mat.color.setHex(tintHex)
      mat.roughness = 0.78
      mat.metalness = 0.05
      this.tintedMaterials.set(key, mat)
    }
    return mat
  }

  createCharacter(
    modelId: KenneyModelId,
    tintHex: number,
    scaleY: number,
    scaleXZ: number,
    acc: AccessoryOptions
  ): BuiltCharacterRig | null {
    const tpl = this.templates.get(modelId) ?? this.templates.values().next().value
    if (!tpl) return null

    const root = new T.Group()
    root.name = `passenger_${modelId}`

    const cloned = SkeletonUtils.clone(tpl.scene)
    cloned.scale.set(scaleY * scaleXZ, scaleY, scaleY * scaleXZ)

    const bones: BuiltCharacterRig['bones'] = {}
    cloned.traverse(obj => {
      if (obj.name === 'head') bones.head = obj
      else if (obj.name === 'torso') bones.torso = obj
      else if (obj.name === 'arm-right') bones.armRight = obj
      else if (obj.name === 'arm-left') bones.armLeft = obj

      if (obj instanceof T.Mesh) {
        obj.castShadow = true
        obj.receiveShadow = true
        obj.frustumCulled = false
        if (obj.material instanceof T.MeshStandardMaterial) {
          obj.material = this.getTintedMaterial(obj.material, tintHex)
        }
      }
    })

    // Attach lightweight low-poly accessories directly to skeleton bones so they animate naturally.
    if (acc.backpack && bones.torso) {
      const pack = new T.Group()
      const main = new T.Mesh(this.accGeos.backpack, this.getAccMat('pack', acc.accentColor, 0.8))
      const pocket = new T.Mesh(this.accGeos.backpackPocket, this.getAccMat('pack2', 0x2e353d, 0.82))
      pocket.position.set(0, -0.04, -0.055)
      pack.add(main, pocket)
      pack.position.set(0, 0.12, -0.11)
      bones.torso.add(pack)
    }

    if (acc.briefcase && bones.armLeft) {
      const bag = new T.Mesh(this.accGeos.briefcase, this.getAccMat('bag', acc.accentColor, 0.65))
      bag.position.set(0.03, -0.14, 0.02)
      bones.armLeft.add(bag)
    }

    if (acc.suitcase) {
      const caseGrp = new T.Group()
      const body = new T.Mesh(this.accGeos.suitcase, this.getAccMat('case', acc.accentColor, 0.45))
      body.position.y = 0.15
      const handle = new T.Mesh(this.accGeos.suitcaseHandle, this.getAccMat('handle', 0x8a929a, 0.35))
      handle.position.set(0, 0.34, 0)
      caseGrp.add(body, handle)
      caseGrp.scale.setScalar(scaleY * 0.85)
      caseGrp.position.set(-0.26 * scaleY * 0.5, 0, -0.04)
      root.add(caseGrp)
    }

    if (acc.hat && bones.head) {
      const hatGrp = new T.Group()
      const crown = new T.Mesh(this.accGeos.hatCrown, this.getAccMat('hat', acc.accentColor, 0.85))
      const brim = new T.Mesh(this.accGeos.hatBrim, this.getAccMat('hat', acc.accentColor, 0.85))
      brim.position.set(0, -0.032, 0.085)
      hatGrp.add(crown, brim)
      hatGrp.position.set(0, 0.27, 0.0)
      bones.head.add(hatGrp)
    }

    if (acc.scarf && bones.torso) {
      const scarf = new T.Mesh(this.accGeos.scarf, this.getAccMat('scarf', acc.accentColor, 0.9))
      scarf.rotation.x = Math.PI / 2
      scarf.position.set(0, 0.21, 0)
      bones.torso.add(scarf)
    }

    if (acc.glasses && bones.head && this.glassesTemplate) {
      const g = this.glassesTemplate.clone()
      g.position.set(0, 0.14, 0.13)
      g.scale.setScalar(0.95)
      bones.head.add(g)
    }

    let phoneMesh: T.Object3D | undefined
    if (bones.armRight) {
      const phoneGrp = new T.Group()
      const phoneBody = new T.Mesh(this.accGeos.phone, this.getAccMat('phone', 0x1a1e24, 0.3))
      const screen = new T.Mesh(
        this.accGeos.phoneScreen,
        this.getAccMat('screen', 0x9fd6ff, 0.2, 0x5ab2ff)
      )
      screen.position.z = 0.006
      phoneGrp.add(phoneBody, screen)
      phoneGrp.position.set(-0.02, -0.10, 0.08)
      phoneGrp.rotation.x = -0.55
      phoneGrp.visible = acc.phone
      bones.armRight.add(phoneGrp)
      phoneMesh = phoneGrp
    }

    root.add(cloned)
    return {
      root,
      model: cloned,
      clips: tpl.clips,
      bones,
      phoneMesh,
    }
  }

  dispose() {
    for (const mat of this.tintedMaterials.values()) mat.dispose()
    this.tintedMaterials.clear()
    for (const mat of this.accMats.values()) mat.dispose()
    this.accMats.clear()
    for (const geo of Object.values(this.accGeos)) geo.dispose()
    this.accGeos = {}
    this.templates.clear()
    this.glassesTemplate = null
    this.ready = false
    this.loadPromise = null
  }
}
