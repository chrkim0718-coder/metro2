import * as T from 'three'
import type {CameraType} from '../game.ts'
import type {WeatherId} from './timeofday.ts'

interface MicroDrop {
  u: number
  v: number
  r: number
  phase: number
}

interface MovingDrop {
  u: number
  v: number
  r: number
  speedMul: number
  tail: number
  wobble: number
}

interface TrailDrop {
  paneId: number
  u: number
  v: number
  r: number
  life: number
}

interface GlassPane {
  id: number
  isFront: boolean
  x0: number
  y0: number
  z0: number
  ux: number
  uy: number
  uz: number
  vx: number
  vy: number
  vz: number
  widthM: number
  heightM: number
}

interface WindStreak {
  x: number
  y: number
  depth: number
  len: number
  speed: number
  phase: number
  alpha: number
}

interface Bolt {
  pts: {x: number; y: number}[]
  branch: {x: number; y: number}[]
  alpha: number
}

export interface TrainWindowSpec {
  length: number
  width: number
  height: number
  floor: number
  doors: number[]
  isCabCar: boolean
  leftDoor: number
  rightDoor: number
}

export interface PrecipFrame {
  dt: number
  speed: number
  camMode: CameraType
  inTunnel: boolean
  lamps: number
  camera: T.PerspectiveCamera
  car: T.Object3D
  train: TrainWindowSpec
}

const SNOW_COUNT = 2600
const RAIN_COUNT = 2400

function makePrecipField(count: number, boxX: number, boxY: number, boxZ: number, isSnow: boolean): T.Points {
  const geo = new T.BufferGeometry()
  const pos = new Float32Array(count * 3)
  const seed = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (Math.random() - 0.5) * boxX
    pos[i * 3 + 1] = (Math.random() - 0.5) * boxY
    pos[i * 3 + 2] = (Math.random() - 0.5) * boxZ
    seed[i * 4] = Math.random()
    seed[i * 4 + 1] = Math.random()
    seed[i * 4 + 2] = Math.random()
    seed[i * 4 + 3] = Math.random()
  }
  geo.setAttribute('position', new T.BufferAttribute(pos, 3))
  geo.setAttribute('aSeed', new T.BufferAttribute(seed, 4))

  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: isSnow ? T.NormalBlending : T.AdditiveBlending,
    uniforms: {
      uTime: {value: 0},
      uCamPos: {value: new T.Vector3()},
      uBox: {value: new T.Vector3(boxX, boxY, boxZ)},
      uColor: {value: new T.Color(isSnow ? 0xeaf2fb : 0xcad8ea)},
      uOpacity: {value: 0},
      uPixelRatio: {value: 1},
      uWind: {value: new T.Vector3(0.8, isSnow ? -1.9 : -19.5, 0.3)},
      uScale: {value: isSnow ? 1.0 : 1.0},
    },
    vertexShader: /* glsl */ `
      attribute vec4 aSeed;
      uniform float uTime;
      uniform vec3 uCamPos;
      uniform vec3 uBox;
      uniform float uPixelRatio;
      uniform vec3 uWind;
      uniform float uScale;
      varying float vAlpha;
      varying float vSeed;
      varying float vDist;

      void main() {
        vec3 p = position;
        float speedMul = 0.68 + aSeed.x * 0.72;
        vec3 drift = uWind * uTime * speedMul;
        ${
          isSnow
            ? `
          float sway = sin(uTime * (0.9 + aSeed.y * 0.9) + aSeed.z * 6.2831) * (0.55 + aSeed.w * 0.85);
          float swayZ = cos(uTime * (0.7 + aSeed.w * 0.8) + aSeed.x * 6.2831) * (0.45 + aSeed.y * 0.75);
          p.x += drift.x + sway;
          p.y += drift.y;
          p.z += drift.z + swayZ;
        `
            : `
          p += drift;
        `
        }
        // Wrap smoothly around camera in 3D world space
        vec3 rel = mod(p - uCamPos + uBox * 0.5, uBox) - uBox * 0.5;
        vec3 world = uCamPos + rel;
        vec4 mv = modelViewMatrix * vec4(world, 1.0);
        float dist = length(mv.xyz);
        vDist = dist;
        vSeed = aSeed.w;
        float nearFade = smoothstep(1.1, 3.2, dist);
        float farFade = 1.0 - smoothstep(uBox.x * 0.28, uBox.x * 0.5, dist);
        vAlpha = nearFade * farFade * (0.42 + 0.48 * aSeed.y);
        float baseSize = ${isSnow ? '(4.8 + aSeed.x * 7.2)' : '(5.5 + aSeed.x * 6.5)'} * uScale;
        gl_PointSize = clamp(baseSize * uPixelRatio * (18.0 / max(dist, 2.0)), 1.0, ${isSnow ? '18.0' : '22.0'});
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying float vAlpha;
      varying float vSeed;
      varying float vDist;

      void main() {
        vec2 uv = gl_PointCoord - 0.5;
        ${
          isSnow
            ? `
          float d = length(uv);
          if (d > 0.5) discard;
          float soft = pow(max(0.0, 1.0 - d * 2.0), 1.65);
          float core = smoothstep(0.24, 0.0, d) * 0.35;
          gl_FragColor = vec4(uColor, (soft + core) * vAlpha * uOpacity);
        `
            : `
          // Elongated raindrop streak
          float streakX = abs(uv.x + uv.y * 0.22);
          float maskX = smoothstep(0.095, 0.0, streakX);
          float maskY = smoothstep(0.5, 0.06, abs(uv.y));
          float a = maskX * maskY * vAlpha * uOpacity * 0.72;
          if (a < 0.01) discard;
          gl_FragColor = vec4(uColor, a);
        `
        }
      }
    `,
  })

  const pts = new T.Points(geo, mat)
  pts.frustumCulled = false
  pts.renderOrder = 8
  pts.visible = false
  return pts
}

export class PrecipitationOverlay {
  private readonly canvas: HTMLCanvasElement
  private readonly ctx: CanvasRenderingContext2D
  private width = 1
  private height = 1
  private dpr = 1
  private mode: WeatherId = 'clear'
  private time = 0
  private _lightning = 0
  private nextFlash = 2.5
  private bolt: Bolt | null = null
  private lastWindSign = -1
  private wiperPhase = 0

  private snowField: T.Points
  private rainField: T.Points

  private readonly microDrops: MicroDrop[] = []
  private readonly movingDrops: MovingDrop[] = []
  private readonly trailDrops: TrailDrop[] = []
  private readonly windStreaks: WindStreak[] = []

  private readonly _v = new T.Vector3()
  private readonly _camRight = new T.Vector3()
  private readonly _carForward = new T.Vector3()
  private readonly _inPts = [new T.Vector3(), new T.Vector3(), new T.Vector3(), new T.Vector3()]
  private readonly _mvp = new T.Matrix4()
  private readonly _vp = new T.Matrix4()
  private readonly visiblePanes: GlassPane[] = []
  private readonly _invCar = new T.Matrix4()

  private readonly onResize = () => this.resize()

  constructor() {
    this.canvas = document.createElement('canvas')
    this.canvas.id = 'gl-precip'
    this.canvas.style.cssText =
      'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:2;opacity:1;display:none;'
    document.body.appendChild(this.canvas)
    this.ctx = this.canvas.getContext('2d')!
    this.snowField = makePrecipField(SNOW_COUNT, 68, 32, 68, true)
    this.rainField = makePrecipField(RAIN_COUNT, 58, 34, 58, false)
    this.snowField.name = 'seoul-3d-snow'
    this.rainField.name = 'seoul-3d-rain'
    window.addEventListener('resize', this.onResize)
    this.resize()
  }

  attachScene(scene: T.Scene) {
    scene.add(this.snowField, this.rainField)
  }

  get lightning(): number {
    return this._lightning
  }

  setMode(nextMode: WeatherId) {
    this.mode = nextMode
    const active =
      nextMode === 'rain' ||
      nextMode === 'wind' ||
      nextMode === 'storm' ||
      nextMode === 'thunder' ||
      nextMode === 'snow'
    this.canvas.style.display = active ? 'block' : 'none'
    this.snowField.visible = nextMode === 'snow'
    this.rainField.visible = nextMode === 'rain' || nextMode === 'storm' || nextMode === 'thunder'
    if (!active) {
      this._lightning = 0
      this.bolt = null
      this.ctx.clearRect(0, 0, this.width, this.height)
    } else if (nextMode === 'storm' || nextMode === 'thunder') {
      this._lightning = nextMode === 'thunder' ? 1.0 : 0.75
      this.nextFlash = nextMode === 'thunder' ? 0.25 : 2.5
    } else {
      this._lightning = 0
      this.bolt = null
    }
  }

  private resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.5)
    this.width = Math.max(1, Math.floor(window.innerWidth * this.dpr))
    this.height = Math.max(1, Math.floor(window.innerHeight * this.dpr))
    this.canvas.width = this.width
    this.canvas.height = this.height
    this.initParticles()
  }

  private initParticles() {
    this.microDrops.length = 0
    this.movingDrops.length = 0
    this.trailDrops.length = 0
    this.windStreaks.length = 0

    const {width, height, dpr} = this
    const areaScale = Math.min(1.6, Math.max(0.75, (window.innerWidth * window.innerHeight) / (1280 * 720)))
    const microCount = 260
    const movingCount = 52
    const windCount = Math.round(140 * areaScale)

    for (let i = 0; i < microCount; i++) {
      this.microDrops.push({
        u: Math.random(),
        v: Math.random(),
        r: (Math.random() * 1.45 + 0.5) * dpr,
        phase: Math.random() * Math.PI * 2,
      })
    }

    for (let i = 0; i < movingCount; i++) {
      const big = Math.random() < 0.42
      this.movingDrops.push({
        u: Math.random(),
        v: Math.random(),
        r: (big ? Math.random() * 2.2 + 1.9 : Math.random() * 1.4 + 1.1) * dpr,
        speedMul: (big ? 1.2 : 0.8) + Math.random() * 0.7,
        tail: big ? 0.09 + Math.random() * 0.08 : 0.045 + Math.random() * 0.045,
        wobble: Math.random() * Math.PI * 2,
      })
    }

    for (let i = 0; i < windCount; i++) {
      const depth = 0.3 + Math.random() * 0.7
      this.windStreaks.push({
        x: Math.random() * width,
        y: Math.random() * height,
        depth,
        len: (60 + Math.random() * 140) * depth * dpr,
        speed: (16 + Math.random() * 18) * depth * dpr,
        phase: Math.random() * Math.PI * 2,
        alpha: 0.14 + depth * 0.24,
      })
    }
  }

  private update3DField(frame: PrecipFrame) {
    const isSnow = this.mode === 'snow'
    const isRain = this.mode === 'rain' || this.mode === 'storm' || this.mode === 'thunder'
    this.snowField.visible = isSnow && !frame.inTunnel
    this.rainField.visible = isRain && !frame.inTunnel
    if (frame.inTunnel) return

    const camPos = frame.camera.position
    const speed = frame.speed
    if (isSnow) {
      const mat = this.snowField.material as T.ShaderMaterial
      mat.uniforms.uTime.value = this.time
      mat.uniforms.uCamPos.value.copy(camPos)
      mat.uniforms.uPixelRatio.value = this.dpr
      mat.uniforms.uOpacity.value = 0.88
      mat.uniforms.uWind.value.set(0.9 + speed * 0.08, -(1.85 + speed * 0.03), 0.35)
      if (frame.lamps > 0.45) mat.uniforms.uColor.value.setHex(0xb8cbe2)
      else mat.uniforms.uColor.value.setHex(0xf2f7fc)
    } else if (isRain) {
      const isStorm = this.mode === 'storm' || this.mode === 'thunder'
      const mat = this.rainField.material as T.ShaderMaterial
      mat.uniforms.uTime.value = this.time
      mat.uniforms.uCamPos.value.copy(camPos)
      mat.uniforms.uPixelRatio.value = this.dpr
      mat.uniforms.uOpacity.value = isStorm ? 0.9 : 0.68
      mat.uniforms.uScale.value = isStorm ? 1.25 : 1.0
      mat.uniforms.uWind.value.set(isStorm ? -4.8 : -2.1, isStorm ? -26 : -19.5, -speed * 0.25)
      if (this._lightning > 0.05) mat.uniforms.uColor.value.setHex(0xeaf2ff)
      else if (frame.lamps > 0.45) mat.uniforms.uColor.value.setHex(0xa8bdd4)
      else mat.uniforms.uColor.value.setHex(0xd4e2f0)
    }
  }

  private clipNearAndTrace(pts: T.Vector3[], camera: T.PerspectiveCamera): boolean {
    const viewPts: T.Vector3[] = []
    for (let i = 0; i < pts.length; i++) {
      this._v.copy(pts[i]).applyMatrix4(camera.matrixWorldInverse)
      viewPts.push(this._v.clone())
    }
    const NEAR = -0.05
    const out: T.Vector3[] = []
    for (let i = 0; i < viewPts.length; i++) {
      const a = viewPts[i]
      const b = viewPts[(i + 1) % viewPts.length]
      const aIn = a.z <= NEAR
      const bIn = b.z <= NEAR
      if (aIn) out.push(a)
      if (aIn !== bIn) {
        const t = (NEAR - a.z) / (b.z - a.z)
        out.push(new T.Vector3(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, NEAR))
      }
    }
    if (out.length < 3) return false
    const {ctx, width, height} = this
    for (let i = 0; i < out.length; i++) {
      const p = out[i].applyMatrix4(camera.projectionMatrix)
      const sx = (p.x * 0.5 + 0.5) * width
      const sy = (0.5 - p.y * 0.5) * height
      if (i === 0) ctx.moveTo(sx, sy)
      else ctx.lineTo(sx, sy)
    }
    ctx.closePath()
    return true
  }

  private applyWindowClip(frame: PrecipFrame): boolean {
    const {camera, car, train, camMode} = frame
    camera.updateMatrixWorld()
    car.updateMatrixWorld()
    this._vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    this._mvp.multiplyMatrices(this._vp, car.matrixWorld)
    this.visiblePanes.length = 0
    this.ctx.beginPath()
    let any = false

    this._invCar.copy(car.matrixWorld).invert()
    const camLocal = this._v.copy(camera.position).applyMatrix4(this._invCar)
    const camZ = camLocal.z

    const addQuad = (
      x0: number, y0: number, z0: number,
      x1: number, y1: number, z1: number,
      x2: number, y2: number, z2: number,
      x3: number, y3: number, z3: number,
      isFront: boolean,
      id: number,
    ) => {
      this._inPts[0].set(x0, y0, z0).applyMatrix4(car.matrixWorld)
      this._inPts[1].set(x1, y1, z1).applyMatrix4(car.matrixWorld)
      this._inPts[2].set(x2, y2, z2).applyMatrix4(car.matrixWorld)
      this._inPts[3].set(x3, y3, z3).applyMatrix4(car.matrixWorld)
      if (this.clipNearAndTrace(this._inPts, camera)) {
        any = true
        const ux = x1 - x0, uy = y1 - y0, uz = z1 - z0
        const vx = x3 - x0, vy = y3 - y0, vz = z3 - z0
        this.visiblePanes.push({
          id, isFront, x0, y0, z0, ux, uy, uz, vx, vy, vz,
          widthM: Math.hypot(ux, uy, uz),
          heightM: Math.hypot(vx, vy, vz),
        })
      }
    }

    const half = train.width / 2
    const b = train.floor
    const D = 1.3
    const front = -train.length / 2 + (train.isCabCar ? 0.48 : 0.36)
    const back = train.length / 2 - 0.36
    const cabBack = train.isCabCar
      ? Math.min(train.doors[0] - D / 2 - 0.135, -train.length / 2 + 2.21)
      : front + 0.05

    if (camMode === 'cab') {
      const w = half * 0.90
      const zFront = -train.length / 2 + 0.19
      const yBot = b + 1.05
      const yTop = train.height - 0.44
      addQuad(-w, yBot, zFront, w, yBot, zFront, w, yTop, zFront + 0.06, -w, yTop, zFront + 0.06, true, 1)

      const size = Math.min(0.704, (cabBack - front) * 0.55)
      const dc = cabBack - size / 2 - 0.09
      const wwFront = Math.max(0.07, dc - size / 2 - front - 0.08) - 0.0715
      const midFront = (front + dc - size / 2) / 2
      const hhFront = (0.906 - 0.0715) / 2
      const wwDoor = size - 0.187 - 0.0715
      const hhDoor = (0.915 - 0.0715) / 2
      for (const side of [-1, 1]) {
        const x = side * (half - 0.115)
        const baseId = side < 0 ? 10 : 20
        if (wwFront > 0.05) {
          addQuad(
            x, b + 1.302 - hhFront, midFront - wwFront / 2,
            x, b + 1.302 - hhFront, midFront + wwFront / 2,
            x, b + 1.302 + hhFront, midFront + wwFront / 2,
            x, b + 1.302 + hhFront, midFront - wwFront / 2,
            false, baseId + 1,
          )
        }
        if (wwDoor > 0.05) {
          addQuad(
            x, b + 1.238 - hhDoor, dc - wwDoor / 2,
            x, b + 1.238 - hhDoor, dc + wwDoor / 2,
            x, b + 1.238 + hhDoor, dc + wwDoor / 2,
            x, b + 1.238 + hhDoor, dc - wwDoor / 2,
            false, baseId + 2,
          )
        }
      }
    } else {
      for (const side of [-1, 1]) {
        const sideId = side < 0 ? 100 : 200
        const xSaloon = side * (half - 0.014)
        const xDoor = side * (half - 0.029 - 0.014)
        for (let j = 0; j <= train.doors.length; j++) {
          const a = j === 0 ? (train.isCabCar ? cabBack : front) : train.doors[j - 1] + D / 2
          const v = j === train.doors.length ? back : train.doors[j] - D / 2
          const len = v - a
          const mid = (a + v) / 2
          if (Math.abs(mid - camZ) > 5.5) continue
          const end = j === train.doors.length || j === 0
          const ww = Math.max(0, Math.min(len - D - 0.106, end ? 1.19 : 2.34)) - 0.0715
          if (ww > 0.08) {
            const wy = b + 1.277
            const hh = (0.916 - 0.0715) / 2
            const hw = ww / 2
            addQuad(xSaloon, wy - hh, mid - hw, xSaloon, wy - hh, mid + hw, xSaloon, wy + hh, mid + hw, xSaloon, wy + hh, mid - hw, false, sideId + j)
          }
        }
        const doorOpen = side < 0 ? train.leftDoor : train.rightDoor
        const slide = doorOpen * (D / 2 - 0.008)
        const doorW = Math.min(0.565, D / 2 - 0.008 - 0.142) - 0.0715
        const wyDoor = b + 1.25
        const hhDoor = (0.946 - 0.0715) / 2
        const hwDoor = doorW / 2
        for (let di = 0; di < train.doors.length; di++) {
          const zDoor = train.doors[di]
          if (Math.abs(zDoor - camZ) > 5.5) continue
          const zMin = zDoor - D / 2
          const zMax = zDoor + D / 2
          for (const d of [-1, 1]) {
            const center = zDoor + (d * D) / 4 + d * slide
            const lo = Math.max(zMin, center - hwDoor)
            const hi = Math.min(zMax, center + hwDoor)
            if (hi - lo > 0.04) {
              addQuad(xDoor, wyDoor - hhDoor, lo, xDoor, wyDoor - hhDoor, hi, xDoor, wyDoor + hhDoor, hi, xDoor, wyDoor + hhDoor, lo, false, sideId + 30 + di * 2 + (d > 0 ? 1 : 0))
            }
          }
        }
      }
    }

    if (any) this.ctx.clip()
    return any
  }

  private projectPaneUV(pane: GlassPane, u: number, v: number, out: {sx: number; sy: number; scale: number}): boolean {
    const lx = pane.x0 + pane.ux * u + pane.vx * v
    const ly = pane.y0 + pane.uy * u + pane.vy * v
    const lz = pane.z0 + pane.uz * u + pane.vz * v
    const m = this._mvp.elements
    const cw = m[3] * lx + m[7] * ly + m[11] * lz + m[15]
    if (cw <= 0.1) return false
    const cx = m[0] * lx + m[4] * ly + m[8] * lz + m[12]
    const cy = m[1] * lx + m[5] * ly + m[9] * lz + m[13]
    out.sx = (cx / cw * 0.5 + 0.5) * this.width
    out.sy = (0.5 - cy / cw * 0.5) * this.height
    out.scale = Math.max(0.32, Math.min(2.0, 1.45 / cw))
    return true
  }

  private inWiperArc(u: number, v: number, wiperAngle: number): boolean {
    // Check driver & co-driver wiper arcs anchored at bottom of front glass
    const dxL = u - 0.28
    const dyL = v
    const rL = Math.hypot(dxL, dyL)
    if (rL > 0.08 && rL < 0.72) {
      const ang = Math.atan2(dxL, dyL)
      if (ang > -0.78 && ang < 0.52 && Math.abs(ang - wiperAngle) < 0.55) return true
    }
    const dxR = u - 0.72
    const rR = Math.hypot(dxR, dyL)
    if (rR > 0.08 && rR < 0.72) {
      const ang = Math.atan2(dxR, dyL)
      if (ang > -0.78 && ang < 0.52 && Math.abs(ang - wiperAngle) < 0.55) return true
    }
    return false
  }

  private drawWiperBlades(pane: GlassPane, wiperAngle: number) {
    const {ctx, dpr} = this
    const pBase = {sx: 0, sy: 0, scale: 1}
    const pTip = {sx: 0, sy: 0, scale: 1}
    for (const anchorU of [0.28, 0.72]) {
      const len = 0.72
      const tipU = anchorU + Math.sin(wiperAngle) * len * 0.56
      const tipV = Math.cos(wiperAngle) * len
      if (!this.projectPaneUV(pane, anchorU, -0.02, pBase)) continue
      if (!this.projectPaneUV(pane, tipU, tipV, pTip)) continue

      ctx.save()
      ctx.lineCap = 'round'
      // Subtle wiped rubber blade shadow + metallic arm
      ctx.strokeStyle = 'rgba(12, 16, 20, 0.85)'
      ctx.lineWidth = Math.max(3, 5.5 * dpr * pBase.scale)
      ctx.beginPath()
      ctx.moveTo(pBase.sx, pBase.sy)
      ctx.lineTo(pTip.sx, pTip.sy)
      ctx.stroke()

      ctx.strokeStyle = 'rgba(52, 58, 66, 0.75)'
      ctx.lineWidth = Math.max(1.2, 2.2 * dpr * pBase.scale)
      ctx.beginPath()
      ctx.moveTo(pBase.sx, pBase.sy)
      ctx.lineTo(pTip.sx, pTip.sy)
      ctx.stroke()
      ctx.restore()
    }
  }

  private drawWindowRain(dt: number, speed: number, inTunnel: boolean, lamps: number, isStorm: boolean, isCab: boolean) {
    const {ctx, width, height, dpr, time} = this
    const filmAlpha = isStorm ? (lamps > 0.4 ? 0.055 : 0.075) : (lamps > 0.4 ? 0.038 : 0.05)
    ctx.fillStyle = lamps > 0.4 ? `rgba(120, 138, 160, ${filmAlpha})` : `rgba(202, 210, 208, ${filmAlpha})`
    ctx.fillRect(0, 0, width, height)

    const wiperSpeed = isStorm ? 4.4 : 2.5
    if (isCab && !inTunnel) {
      this.wiperPhase += dt * wiperSpeed
    }
    const wiperAngle = -0.15 + Math.sin(this.wiperPhase) * 0.62

    const speedRatio = Math.min(2.6, speed / 14) * (isStorm ? 1.45 : 1.0)
    const vib = Math.min(2.0, (isStorm ? 0.55 : 0.28) + speed / 16)
    const windU = (speed < 0.8 ? 0 : speedRatio * 0.55) * (isStorm ? 1.25 : 1.0)
    const gravV = -(0.18 + (isStorm ? 0.09 : 0))

    if (!inTunnel) {
      for (let i = 0; i < this.movingDrops.length; i++) {
        const m = this.movingDrops[i]
        m.u += windU * m.speedMul * dt
        m.v += (gravV * (0.7 + 0.45 * m.speedMul) + Math.sin(time * 7 + m.wobble) * 0.015) * dt
        if (m.u > 1.08) { m.u = -0.05; m.v = Math.random() }
        else if (m.u < -0.08) { m.u = 1.05; m.v = Math.random() }
        if (m.v < -0.08) { m.v = 1.04; m.u = Math.random() }
        else if (m.v > 1.08) { m.v = -0.04; m.u = Math.random() }
      }
    }

    const pt = {sx: 0, sy: 0, scale: 1}
    const ptTail = {sx: 0, sy: 0, scale: 1}
    const paneMap = new Map<number, GlassPane>()

    for (const pane of this.visiblePanes) {
      paneMap.set(pane.id, pane)
      const areaM2 = Math.max(0.25, pane.widthM * pane.heightM)
      const microLimit = Math.min(this.microDrops.length, Math.round((isStorm ? 115 : 85) * areaM2))
      const seedU = ((pane.id * 0.3719) % 1 + 1) % 1
      const seedV = ((pane.id * 0.6183) % 1 + 1) % 1

      for (let i = 0; i < microLimit; i++) {
        const d = this.microDrops[i]
        const u = (d.u + seedU) % 1
        const v = (d.v + seedV) % 1
        if (isCab && pane.isFront && !inTunnel && this.inWiperArc(u, v, wiperAngle)) continue
        if (!this.projectPaneUV(pane, u, v, pt)) continue
        const x = pt.sx + Math.sin(time * 22 + d.phase) * 0.45 * vib * dpr
        const y = pt.sy + Math.cos(time * 25 + d.phase) * 0.4 * vib * dpr
        const r = d.r * pt.scale

        ctx.beginPath()
        ctx.arc(x, y, r, 0, Math.PI * 2)
        ctx.fillStyle = isStorm ? 'rgba(10, 14, 15, 0.46)' : 'rgba(12, 16, 15, 0.4)'
        ctx.fill()

        ctx.beginPath()
        ctx.arc(x - r * 0.26, y + r * 0.26, r * 0.48, 0, Math.PI * 2)
        ctx.fillStyle = 'rgba(248, 252, 250, 0.78)'
        ctx.fill()
      }

      const movingLimit = Math.min(this.movingDrops.length, Math.max(6, Math.round((isStorm ? 22 : 16) * areaM2)))
      for (let i = 0; i < movingLimit; i++) {
        const m = this.movingDrops[i]
        const u = (m.u + seedU) % 1
        const v = (m.v + seedV) % 1
        if (isCab && pane.isFront && !inTunnel && this.inWiperArc(u, v, wiperAngle)) continue
        if (!this.projectPaneUV(pane, u, v, pt)) continue

        let du: number
        let dv: number
        if (pane.isFront) {
          const nx = (u - 0.5) * 2
          const upPush = speed < 1.2 ? 0 : speedRatio * 0.26 * m.speedMul
          du = nx * windU * 0.65 * m.speedMul
          dv = gravV * (0.65 + 0.35 * m.speedMul) + upPush
        } else {
          du = windU * m.speedMul
          dv = gravV * (0.75 + 0.45 * m.speedMul)
        }

        const mag = Math.hypot(du, dv) || 0.001
        const tailU = (du / mag) * m.tail * Math.min(1.6, 0.55 + mag * 1.1)
        const tailV = (dv / mag) * m.tail * Math.min(1.6, 0.55 + mag * 1.1)

        if (!inTunnel && Math.random() < (isStorm ? 0.14 : 0.09) && this.trailDrops.length < 260) {
          this.trailDrops.push({
            paneId: pane.id,
            u,
            v,
            r: Math.max(0.75 * dpr, m.r * (0.28 + Math.random() * 0.28)),
            life: 1.0,
          })
        }

        const r = m.r * pt.scale
        let dropAngle = Math.PI / 2
        let tailLen = 14 * dpr * pt.scale
        if (this.projectPaneUV(pane, u - tailU, v - tailV, ptTail)) {
          const dx = pt.sx - ptTail.sx
          const dy = pt.sy - ptTail.sy
          const screenLen = Math.hypot(dx, dy)
          if (screenLen > 1) {
            dropAngle = Math.atan2(dy, dx)
            tailLen = Math.min(95 * dpr, screenLen)
          }
        }

        ctx.save()
        ctx.translate(pt.sx, pt.sy)
        ctx.rotate(dropAngle)

        const grad = ctx.createLinearGradient(0, 0, -tailLen, 0)
        grad.addColorStop(0, 'rgba(255, 255, 255, 0.72)')
        grad.addColorStop(0.25, 'rgba(20, 26, 25, 0.34)')
        grad.addColorStop(0.7, 'rgba(220, 228, 226, 0.16)')
        grad.addColorStop(1, 'rgba(255, 255, 255, 0)')

        ctx.beginPath()
        ctx.ellipse(-tailLen * 0.42, 0, tailLen * 0.58, r * 0.65, 0, 0, Math.PI * 2)
        ctx.fillStyle = grad
        ctx.fill()

        ctx.beginPath()
        ctx.moveTo(0, r * 0.12)
        ctx.lineTo(-tailLen * 0.85, 0)
        ctx.strokeStyle = 'rgba(245, 250, 248, 0.34)'
        ctx.lineWidth = Math.max(1, r * 0.34)
        ctx.stroke()

        ctx.beginPath()
        ctx.arc(0, 0, r, 0, Math.PI * 2)
        ctx.fillStyle = 'rgba(15, 20, 18, 0.52)'
        ctx.fill()

        ctx.beginPath()
        ctx.arc(-r * 0.28, -r * 0.22, r * 0.52, 0, Math.PI * 2)
        ctx.fillStyle = 'rgba(252, 255, 254, 0.88)'
        ctx.fill()

        ctx.restore()
      }

      if (isCab && pane.isFront && !inTunnel) {
        this.drawWiperBlades(pane, wiperAngle)
      }
    }

    for (let i = this.trailDrops.length - 1; i >= 0; i--) {
      const td = this.trailDrops[i]
      td.life -= dt * 0.75
      if (td.life <= 0) {
        this.trailDrops.splice(i, 1)
        continue
      }
      const pane = paneMap.get(td.paneId)
      if (!pane || !this.projectPaneUV(pane, td.u, td.v, pt)) continue
      if (isCab && pane.isFront && !inTunnel && this.inWiperArc(td.u, td.v, wiperAngle)) {
        this.trailDrops.splice(i, 1)
        continue
      }
      const r = td.r * pt.scale
      ctx.beginPath()
      ctx.arc(pt.sx, pt.sy, r, 0, Math.PI * 2)
      ctx.fillStyle = `rgba(14, 18, 17, ${0.4 * td.life})`
      ctx.fill()
      ctx.beginPath()
      ctx.arc(pt.sx - r * 0.25, pt.sy + r * 0.25, r * 0.48, 0, Math.PI * 2)
      ctx.fillStyle = `rgba(248, 252, 250, ${0.7 * td.life})`
      ctx.fill()
    }
  }

  private drawWind(dt: number, speed: number, interior: boolean, inTunnel: boolean, lamps: number) {
    if (inTunnel) return
    const {ctx, width, height, dpr, time} = this
    const stepScale = dt * 60
    const boost = 1 + Math.min(1.6, speed / 18)
    const dirSign = interior && Math.abs(this.lastWindSign) > 0.15 ? Math.sign(this.lastWindSign) : -1
    ctx.lineCap = 'round'

    if (interior) {
      ctx.fillStyle = lamps > 0.4 ? 'rgba(170, 184, 200, 0.035)' : 'rgba(220, 228, 225, 0.04)'
      ctx.fillRect(0, 0, width, height)
    }

    for (let i = 0; i < this.windStreaks.length; i++) {
      const w = this.windStreaks[i]
      const vx = dirSign * w.speed * boost * stepScale
      const vy = (Math.sin(time * 2.8 + w.phase) * 1.8 + 0.9) * w.depth * stepScale * dpr
      w.x += vx
      w.y += vy
      if (w.x < -w.len - 40 * dpr || w.x > width + w.len + 40 * dpr || w.y > height + 40 * dpr) {
        w.x = dirSign < 0 ? width + Math.random() * 140 * dpr : -w.len - Math.random() * 140 * dpr
        w.y = Math.random() * height
      }
      const tailX = w.x - dirSign * w.len
      const grad = ctx.createLinearGradient(w.x, w.y, tailX, w.y - vy * 2)
      grad.addColorStop(0, 'rgba(240, 246, 250, 0)')
      grad.addColorStop(0.5, `rgba(240, 246, 250, ${w.alpha * (interior ? 1.25 : 0.9)})`)
      grad.addColorStop(1, 'rgba(240, 246, 250, 0)')
      ctx.strokeStyle = grad
      ctx.lineWidth = (1.1 + w.depth * 1.4) * dpr
      ctx.beginPath()
      ctx.moveTo(w.x, w.y)
      ctx.lineTo(tailX, w.y - vy * 1.6)
      ctx.stroke()
    }
  }

  update(frame: PrecipFrame) {
    if (
      this.mode !== 'rain' &&
      this.mode !== 'wind' &&
      this.mode !== 'storm' &&
      this.mode !== 'thunder' &&
      this.mode !== 'snow'
    ) {
      this.snowField.visible = false
      this.rainField.visible = false
      return
    }
    const dt = Math.min(frame.dt || 1 / 60, 0.05)
    this.time += dt
    this.update3DField(frame)

    const {ctx, width, height, dpr} = this
    ctx.clearRect(0, 0, width, height)

    const isCab = frame.camMode === 'cab'
    const interior = isCab || frame.camMode === 'passenger' || frame.camMode === 'window'
    const inTunnel = frame.inTunnel
    const lamps = frame.lamps
    const speed = frame.speed

    frame.camera.updateMatrixWorld()
    const e = frame.camera.matrixWorld.elements
    this._camRight.set(e[0], e[1], e[2])
    this._carForward.set(0, 0, -1).applyQuaternion(frame.car.quaternion)
    this.lastWindSign = -this._carForward.dot(this._camRight)

    ctx.save()
    if (interior && !this.applyWindowClip(frame)) {
      ctx.restore()
      return
    }

    if (this.mode === 'rain') {
      if (interior) this.drawWindowRain(dt, speed, inTunnel, lamps, false, isCab)
    } else if (this.mode === 'storm' || this.mode === 'thunder') {
      const isThunder = this.mode === 'thunder'
      if (interior) this.drawWindowRain(dt, speed, inTunnel, lamps, true, isCab)
      this.drawWind(dt, speed * (isThunder ? 1.4 : 1.25), interior, inTunnel, lamps)

      if (!inTunnel) {
        this.nextFlash -= dt
        if (this.nextFlash <= 0) {
          this._lightning = isThunder ? 1.0 : 0.65 + Math.random() * 0.35
          this.nextFlash = isThunder ? 1.2 + Math.random() * 2.6 : 2.8 + Math.random() * 5.2
          if (isThunder) {
            const x0 = width * (0.15 + Math.random() * 0.7)
            const y0 = height * (0.02 + Math.random() * 0.12)
            const yEnd = height * (0.45 + Math.random() * 0.25)
            const segs = 10
            const pts = [{x: x0, y: y0}]
            for (let s = 1; s <= segs; s++) {
              const prev = pts[s - 1]
              pts.push({
                x: prev.x + (Math.random() - 0.5) * 44 * dpr,
                y: y0 + ((yEnd - y0) * s) / segs,
              })
            }
            const branchIdx = 3 + Math.floor(Math.random() * 4)
            const branch = [pts[branchIdx]]
            for (let b = 1; b <= 4; b++) {
              const prev = branch[b - 1]
              branch.push({
                x: prev.x + (Math.random() < 0.5 ? -1 : 1) * (18 + Math.random() * 24) * dpr,
                y: prev.y + (22 + Math.random() * 18) * dpr,
              })
            }
            this.bolt = {pts, branch, alpha: 1.0}
          }
        }
        if (isThunder && this.bolt && this.bolt.alpha > 0.03) {
          const bolt = this.bolt
          ctx.save()
          ctx.lineCap = 'round'
          ctx.lineJoin = 'round'
          const strokeBolt = (pts: {x: number; y: number}[], w: number, a: number) => {
            ctx.beginPath()
            ctx.moveTo(pts[0].x, pts[0].y)
            for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y)
            ctx.strokeStyle = `rgba(210, 230, 255, ${a * 0.45})`
            ctx.lineWidth = w * 3.5
            ctx.stroke()
            ctx.strokeStyle = `rgba(255, 255, 255, ${a})`
            ctx.lineWidth = w
            ctx.stroke()
          }
          strokeBolt(bolt.pts, 2.6 * dpr, bolt.alpha)
          strokeBolt(bolt.branch, 1.5 * dpr, bolt.alpha * 0.8)
          ctx.restore()
          bolt.alpha *= Math.exp(-dt * 11)
        }
        if (this._lightning > 0.01) {
          ctx.fillStyle = `rgba(218, 232, 255, ${
            this._lightning * (interior ? (isThunder ? 0.36 : 0.24) : isThunder ? 0.48 : 0.34)
          })`
          ctx.fillRect(0, 0, width, height)
          this._lightning *= Math.exp(-dt * (isThunder ? 7.5 : 9))
        }
      } else {
        this._lightning = 0
      }
    } else if (this.mode === 'wind') {
      this.drawWind(dt, speed, interior, inTunnel, lamps)
    }
    ctx.restore()
  }

  dispose() {
    window.removeEventListener('resize', this.onResize)
    this.snowField.removeFromParent()
    this.snowField.geometry.dispose()
    ;(this.snowField.material as T.Material).dispose()
    this.rainField.removeFromParent()
    this.rainField.geometry.dispose()
    ;(this.rainField.material as T.Material).dispose()
    this.canvas.remove()
  }
}
