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

interface ExtRain {
  x: number
  y: number
  depth: number
  len: number
  speed: number
  alpha: number
}

interface SnowFlake {
  x: number
  y: number
  depth: number
  r: number
  vy: number
  phase: number
  sway: number
  alpha: number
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

  private readonly microDrops: MicroDrop[] = []
  private readonly movingDrops: MovingDrop[] = []
  private readonly trailDrops: TrailDrop[] = []
  private readonly extRain: ExtRain[] = []
  private readonly snowFlakes: SnowFlake[] = []
  private readonly windStreaks: WindStreak[] = []

  private readonly _v = new T.Vector3()
  private readonly _camRight = new T.Vector3()
  private readonly _carForward = new T.Vector3()
  private readonly _inPts = [new T.Vector3(), new T.Vector3(), new T.Vector3(), new T.Vector3()]
  private readonly _mvp = new T.Matrix4()
  private readonly _vp = new T.Matrix4()
  private readonly visiblePanes: GlassPane[] = []

  private readonly onResize = () => this.resize()

  constructor() {
    this.canvas = document.createElement('canvas')
    this.canvas.id = 'gl-precip'
    this.canvas.style.cssText =
      'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:2;opacity:1;display:none;'
    document.body.appendChild(this.canvas)
    this.ctx = this.canvas.getContext('2d')!
    window.addEventListener('resize', this.onResize)
    this.resize()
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
    this.extRain.length = 0
    this.snowFlakes.length = 0
    this.windStreaks.length = 0

    const {width, height, dpr} = this
    const areaScale = Math.min(1.6, Math.max(0.75, (window.innerWidth * window.innerHeight) / (1280 * 720)))
    const microCount = 260
    const movingCount = 48
    const extRainCount = Math.round(340 * areaScale)
    const snowCount = Math.round(380 * areaScale)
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
      const big = Math.random() < 0.4
      this.movingDrops.push({
        u: Math.random(),
        v: Math.random(),
        r: (big ? Math.random() * 2.2 + 1.9 : Math.random() * 1.4 + 1.1) * dpr,
        speedMul: (big ? 1.2 : 0.8) + Math.random() * 0.7,
        tail: big ? 0.09 + Math.random() * 0.08 : 0.045 + Math.random() * 0.045,
        wobble: Math.random() * Math.PI * 2,
      })
    }

    for (let i = 0; i < extRainCount; i++) {
      const depth = 0.35 + Math.random() * 0.65
      this.extRain.push({
        x: Math.random() * width,
        y: Math.random() * height,
        depth,
        len: (22 + Math.random() * 32) * depth * dpr,
        speed: (18 + Math.random() * 14) * depth * dpr,
        alpha: 0.2 + depth * 0.3,
      })
    }

    for (let i = 0; i < snowCount; i++) {
      const depth = 0.3 + Math.random() * 0.7
      this.snowFlakes.push({
        x: Math.random() * width,
        y: Math.random() * height,
        depth,
        r: (1.3 + Math.random() * 2.2) * depth * dpr,
        vy: (1.4 + Math.random() * 1.8) * depth * dpr,
        phase: Math.random() * Math.PI * 2,
        sway: (0.7 + Math.random() * 1.1) * dpr,
        alpha: 0.32 + depth * 0.42,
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

    const camLocal = this._v.copy(camera.position).applyMatrix4(car.matrixWorld.clone().invert())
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
      // Front cab windshields (matched to nose.ts L2 bounds, clipped above dashboard lip)
      const w = half * 0.90
      const zFront = -train.length / 2 + 0.19
      const yBot = b + 1.05
      const yTop = train.height - 0.44
      addQuad(-w, yBot, zFront, w, yBot, zFront, w, yTop, zFront + 0.06, -w, yTop, zFront + 0.06, true, 1)

      // Cab side windows (left & right crewSide, using inner wall plane & gasket inset)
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
      // Saloon side windows & door windows (matched to shell.ts exact glass X-plane & cutout)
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
        // Door windows (shifted by door slide and clipped to doorway opening so open doors don't draw on walls)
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

  private drawWindowRain(dt: number, speed: number, inTunnel: boolean, lamps: number, isStorm: boolean, _isCab: boolean) {
    const {ctx, width, height, dpr, time} = this
    const filmAlpha = isStorm ? (lamps > 0.4 ? 0.065 : 0.085) : (lamps > 0.4 ? 0.045 : 0.06)
    ctx.fillStyle = lamps > 0.4 ? `rgba(120, 138, 160, ${filmAlpha})` : `rgba(202, 210, 208, ${filmAlpha})`
    ctx.fillRect(0, 0, width, height)

    const speedRatio = Math.min(2.6, speed / 14) * (isStorm ? 1.45 : 1.0)
    const vib = Math.min(2.0, (isStorm ? 0.55 : 0.28) + speed / 16)
    const windU = (speed < 0.8 ? 0 : speedRatio * 0.55) * (isStorm ? 1.25 : 1.0)
    const gravV = -(0.18 + (isStorm ? 0.09 : 0))

    // Advance glass-space moving drops once per frame
    if (!inTunnel) {
      for (let i = 0; i < this.movingDrops.length; i++) {
        const m = this.movingDrops[i]
        m.u += windU * m.speedMul * dt
        m.v += (gravV * (0.7 + 0.45 * m.speedMul) + Math.sin(time * 7 + m.wobble) * 0.015) * dt
        if (m.u > 1.08) {
          m.u = -0.05
          m.v = Math.random()
        } else if (m.u < -0.08) {
          m.u = 1.05
          m.v = Math.random()
        }
        if (m.v < -0.08) {
          m.v = 1.04
          m.u = Math.random()
        } else if (m.v > 1.08) {
          m.v = -0.04
          m.u = Math.random()
        }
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
        if (!this.projectPaneUV(pane, u, v, pt)) continue

        // True 3D glass-plane streak direction: radial updraft on windshield, aft+gravity on side windows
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

  private drawExteriorRain(dt: number, speed: number, inTunnel: boolean, lamps: number, isStorm: boolean) {
    if (inTunnel) return
    const {ctx, width, height, dpr} = this
    const stepScale = dt * 60
    const slant = (isStorm ? -0.36 : -0.22) - Math.min(0.45, speed / 55)
    const cosA = Math.cos(slant)
    const sinA = Math.sin(slant)
    ctx.lineCap = 'round'

    const count = isStorm ? this.extRain.length : Math.floor(this.extRain.length * 0.78)
    for (let i = 0; i < count; i++) {
      const r = this.extRain[i]
      const v = (r.speed * (isStorm ? 1.45 : 1.0) + speed * 0.38 * r.depth * dpr) * stepScale
      r.x += sinA * v
      r.y += cosA * v
      if (r.y > height + 40 * dpr || r.x < -50 * dpr || r.x > width + 50 * dpr) {
        r.x = Math.random() * (width + 180 * dpr) - 50 * dpr
        r.y = -30 * dpr - Math.random() * 60 * dpr
      }
      const alpha = Math.min(0.75, r.alpha * (isStorm ? 1.35 : 1.0))
      ctx.strokeStyle =
        lamps > 0.4 ? `rgba(210, 224, 242, ${alpha * 0.88})` : `rgba(232, 238, 244, ${alpha})`
      ctx.lineWidth = (isStorm ? 1.2 + r.depth * 1.2 : 0.9 + r.depth * 1.0) * dpr
      ctx.beginPath()
      ctx.moveTo(r.x, r.y)
      ctx.lineTo(r.x - sinA * r.len * (isStorm ? 1.35 : 1.0), r.y - cosA * r.len * (isStorm ? 1.35 : 1.0))
      ctx.stroke()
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

  private drawSnow(dt: number, speed: number, interior: boolean, inTunnel: boolean, lamps: number, isCab: boolean) {
    if (inTunnel) return
    const {ctx, width, height, dpr, time} = this
    const stepScale = dt * 60
    const dirSign = interior && Math.abs(this.lastWindSign) > 0.15 ? Math.sign(this.lastWindSign) : -1
    const radialFront = isCab && Math.abs(this.lastWindSign) < 0.55
    const cx = width * 0.5
    const cy = height * 0.46

    if (interior) {
      ctx.fillStyle = lamps > 0.4 ? 'rgba(180, 200, 225, 0.05)' : 'rgba(230, 238, 246, 0.06)'
      ctx.fillRect(0, 0, width, height)
    }

    ctx.lineCap = 'round'
    for (let i = 0; i < this.snowFlakes.length; i++) {
      const f = this.snowFlakes[i]
      if (radialFront) {
        const dx = f.x - cx
        const dy = f.y - cy
        const dist = Math.hypot(dx, dy) || 1
        const radSpeed = (0.6 + speed * 0.42) * f.depth * (0.25 + dist / (width * 0.55)) * stepScale * dpr
        f.x += (dx / dist) * radSpeed + Math.sin(time * 1.8 + f.phase) * 0.35 * dpr
        f.y += (dy / dist) * radSpeed + f.vy * 0.45 * stepScale

        if (f.x < -30 * dpr || f.x > width + 30 * dpr || f.y < -30 * dpr || f.y > height + 30 * dpr) {
          const ang = Math.random() * Math.PI * 2
          const r0 = 20 + Math.random() * width * 0.25
          f.x = cx + Math.cos(ang) * r0
          f.y = cy + Math.sin(ang) * r0 * 0.65
        }

        const len = Math.min(26 * dpr, (2 + speed * 0.45) * f.depth * (dist / (width * 0.5)) * dpr)
        const tx = f.x - (dx / dist) * len
        const ty = f.y - (dy / dist) * len
        const grad = ctx.createLinearGradient(f.x, f.y, tx, ty)
        grad.addColorStop(0, `rgba(248, 251, 255, ${f.alpha * 0.85})`)
        grad.addColorStop(1, 'rgba(248, 251, 255, 0)')
        ctx.strokeStyle = grad
        ctx.lineWidth = f.r * 0.95
        ctx.beginPath()
        ctx.moveTo(f.x, f.y)
        ctx.lineTo(tx, ty)
        ctx.stroke()
      } else {
        const windX = interior ? dirSign * (3.2 + speed * 0.55) * dpr : -(0.75 + speed * 0.1) * dpr
        const swayX = Math.sin(time * 1.6 + f.phase) * f.sway * f.depth
        f.x += (windX * f.depth + swayX) * stepScale
        f.y += f.vy * (interior ? 1.25 : 1.0) * stepScale

        if (f.y > height + 25 * dpr) {
          f.y = -15 * dpr
          f.x = Math.random() * (width + 120 * dpr)
        } else if (f.x < -60 * dpr) {
          f.x = width + 30 * dpr
          f.y = Math.random() * height
        } else if (f.x > width + 60 * dpr) {
          f.x = -30 * dpr
          f.y = Math.random() * height
        }

        if (interior && speed > 3) {
          const streak = Math.min(34 * dpr, (6 + speed * 0.85) * f.depth * dpr)
          const tx = f.x - dirSign * streak
          const ty = f.y - streak * 0.22
          const grad = ctx.createLinearGradient(f.x, f.y, tx, ty)
          grad.addColorStop(0, `rgba(248, 251, 255, ${f.alpha * 0.85})`)
          grad.addColorStop(1, 'rgba(248, 251, 255, 0)')
          ctx.strokeStyle = grad
          ctx.lineWidth = f.r * 1.05
          ctx.beginPath()
          ctx.moveTo(f.x, f.y)
          ctx.lineTo(tx, ty)
          ctx.stroke()
        } else {
          ctx.beginPath()
          ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2)
          ctx.fillStyle = `rgba(248, 251, 255, ${f.alpha})`
          ctx.fill()
        }
      }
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
      return
    }
    const dt = Math.min(frame.dt || 1 / 60, 0.05)
    this.time += dt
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
      else this.drawExteriorRain(dt, speed, inTunnel, lamps, false)
    } else if (this.mode === 'storm' || this.mode === 'thunder') {
      const isThunder = this.mode === 'thunder'
      if (interior) this.drawWindowRain(dt, speed, inTunnel, lamps, true, isCab)
      else this.drawExteriorRain(dt, speed, inTunnel, lamps, true)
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
    } else if (this.mode === 'snow') {
      this.drawSnow(dt, speed, interior, inTunnel, lamps, isCab)
    }
    ctx.restore()
  }

  dispose() {
    window.removeEventListener('resize', this.onResize)
    this.canvas.remove()
  }
}
