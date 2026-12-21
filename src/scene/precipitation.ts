import * as T from 'three'
import type {CameraType} from '../game.ts'
import type {WeatherId} from './timeofday.ts'

interface MicroDrop {
  u: number
  v: number
  r: number
  phase: number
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
  underground?: boolean
  outside?: number
  lamps: number
  camera: T.PerspectiveCamera
  car: T.Object3D
  train: TrainWindowSpec
}

const SNOW_NEAR_COUNT = 1600
const SNOW_MID_COUNT = 2800
const SNOW_FAR_COUNT = 3400
const RAIN_NEAR_COUNT = 2600
const RAIN_FAR_COUNT = 3000

const WIPER_BINS = 32
const WIPER_ANG_MIN = -0.85
const WIPER_ANG_MAX = 0.60

function makeSnowField(
  count: number,
  boxX: number,
  boxY: number,
  boxZ: number,
  minSize: number,
  maxSize: number,
  maxPointPx: number,
): T.Points {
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
    blending: T.NormalBlending,
    uniforms: {
      uTime: {value: 0},
      uCamPos: {value: new T.Vector3()},
      uBox: {value: new T.Vector3(boxX, boxY, boxZ)},
      uColor: {value: new T.Color(0xf4f8fd)},
      uOpacity: {value: 0},
      uPixelRatio: {value: 1},
      uWind: {value: new T.Vector3(0.65, -1.6, 0.25)},
      uTrainVel: {value: new T.Vector3(0, 0, 0)},
      uInvCar: {value: new T.Matrix4()},
      uCarHalf: {value: new T.Vector3(1.65, 3.85, 10.2)},
      uCarFloor: {value: 0.9},
      uSizeRange: {value: new T.Vector2(minSize, maxSize)},
      uMaxPx: {value: maxPointPx},
    },
    vertexShader: /* glsl */ `
      attribute vec4 aSeed;
      uniform float uTime;
      uniform vec3 uCamPos;
      uniform vec3 uBox;
      uniform float uPixelRatio;
      uniform vec3 uWind;
      uniform vec3 uTrainVel;
      uniform mat4 uInvCar;
      uniform vec3 uCarHalf;
      uniform float uCarFloor;
      uniform vec2 uSizeRange;
      uniform float uMaxPx;
      varying float vAlpha;
      varying float vTint;
      varying vec2 vFlowDir;
      varying float vStretch;

      void main() {
        vec3 p = position;
        float speedMul = 0.62 + aSeed.x * 0.78;
        vec3 drift = uWind * speedMul;
        float phase = aSeed.z * 31.4159 + uTime * (0.65 + aSeed.y * 0.95);
        vec3 sway = vec3(
          sin(phase) * (0.38 + aSeed.w * 0.65),
          sin(phase * 0.53 + aSeed.x * 6.2831) * 0.14,
          cos(phase * 0.74) * (0.34 + aSeed.y * 0.58)
        );
        p += drift * uTime + sway;

        // Wrap smoothly around camera in 3D world space
        vec3 rel = mod(p - uCamPos + uBox * 0.5, uBox) - uBox * 0.5;
        vec3 world = uCamPos + rel;

        // Cull flakes inside the train car envelope so snow never enters the cab/cabin
        vec3 localCar = (uInvCar * vec4(world, 1.0)).xyz;
        bool insideCar =
          abs(localCar.x) < uCarHalf.x &&
          localCar.y > uCarFloor - 0.4 &&
          localCar.y < uCarHalf.y &&
          abs(localCar.z) < uCarHalf.z;
        if (insideCar) {
          gl_Position = vec4(-2.0, -2.0, 0.0, 1.0);
          gl_PointSize = 1.0;
          vAlpha = 0.0;
          vTint = 0.5;
          vFlowDir = vec2(0.0, -1.0);
          vStretch = 0.0;
          return;
        }

        vec4 mv = modelViewMatrix * vec4(world, 1.0);
        vec4 clip0 = projectionMatrix * mv;
        float dist = length(mv.xyz);

        // Relative screen-space motion vector for realistic speed streaks
        vec3 relVel = drift - uTrainVel;
        vec4 clip1 = projectionMatrix * (modelViewMatrix * vec4(world + relVel * 0.024, 1.0));
        vec2 ndc0 = clip0.xy / max(abs(clip0.w), 0.001);
        vec2 ndc1 = clip1.xy / max(abs(clip1.w), 0.001);
        vec2 flow = ndc1 - ndc0;
        float flowLen = length(flow);
        vFlowDir = flowLen > 1e-4 ? flow / flowLen : vec2(0.0, -1.0);
        vStretch = clamp(flowLen * 11.5, 0.0, 0.78);
        vTint = aSeed.w;

        // Smooth box-edge fade + near/far fade
        vec3 boxNorm = abs(rel) / (uBox * 0.5);
        float edgeFade = 1.0 - smoothstep(0.68, 0.99, max(boxNorm.x, max(boxNorm.y, boxNorm.z)));
        float nearFade = smoothstep(1.35, 3.1, dist);
        vAlpha = edgeFade * nearFade * (0.52 + 0.45 * aSeed.y);

        float baseSize = mix(uSizeRange.x, uSizeRange.y, aSeed.x * aSeed.x);
        float radiusPx = clamp(baseSize * uPixelRatio * (19.5 / max(dist, 1.6)), 1.6, uMaxPx);
        float trailPx = min(radiusPx * 1.45, vStretch * radiusPx * 1.9);
        gl_PointSize = clamp(radiusPx + trailPx, 1.6, uMaxPx * 1.8);
        gl_Position = clip0;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying float vAlpha;
      varying float vTint;
      varying vec2 vFlowDir;
      varying float vStretch;

      void main() {
        if (vAlpha <= 0.004) discard;
        vec2 uv = (gl_PointCoord - 0.5) * 2.0;
        vec2 p = vec2(uv.x, -uv.y);
        vec2 dir = vFlowDir;
        vec2 perp = vec2(-dir.y, dir.x);
        float aspect = 1.0 + vStretch * 2.2;
        vec2 q = vec2(dot(p, dir), dot(p, perp) * aspect);
        float r = length(q);
        if (r > 1.0) discard;
        // Dual soft outer halo + crisp bright snowflake core
        float glow = 1.0 - smoothstep(0.10, 1.0, r);
        float core = 1.0 - smoothstep(0.12, 0.64, r);
        float alpha = (0.44 * glow + 0.56 * core) * vAlpha * uOpacity;
        vec3 flakeTint = mix(vec3(0.85, 0.935, 1.0), vec3(1.0, 0.99, 0.945), vTint);
        gl_FragColor = vec4(uColor * flakeTint, alpha);
      }
    `,
  })

  const pts = new T.Points(geo, mat)
  pts.frustumCulled = false
  pts.renderOrder = 8
  pts.visible = false
  return pts
}

function makeRainStreaks(
  count: number,
  boxX: number,
  boxY: number,
  boxZ: number,
  widthMin: number,
  widthMax: number,
  lenMin: number,
  lenMax: number,
): T.Mesh {
  const base = new T.BufferGeometry()
  // Unit quad: x in [-0.5, 0.5] across streak, y in [-0.5, 0.5] along streak (-0.5 tail, +0.5 leading head)
  base.setAttribute(
    'position',
    new T.BufferAttribute(
      new Float32Array([
        -0.5, -0.5, 0,
         0.5, -0.5, 0,
         0.5,  0.5, 0,
        -0.5, -0.5, 0,
         0.5,  0.5, 0,
        -0.5,  0.5, 0,
      ]),
      3,
    ),
  )

  const geo = new T.InstancedBufferGeometry()
  geo.setAttribute('position', base.getAttribute('position'))
  geo.instanceCount = count

  const offsets = new Float32Array(count * 3)
  const seeds = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) {
    offsets[i * 3] = (Math.random() - 0.5) * boxX
    offsets[i * 3 + 1] = (Math.random() - 0.5) * boxY
    offsets[i * 3 + 2] = (Math.random() - 0.5) * boxZ
    seeds[i * 4] = Math.random()
    seeds[i * 4 + 1] = Math.random()
    seeds[i * 4 + 2] = Math.random()
    seeds[i * 4 + 3] = Math.random()
  }
  geo.setAttribute('aOffset', new T.InstancedBufferAttribute(offsets, 3))
  geo.setAttribute('aSeed', new T.InstancedBufferAttribute(seeds, 4))
  base.dispose()

  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: T.DoubleSide,
    blending: T.NormalBlending,
    uniforms: {
      uTime: {value: 0},
      uCamPos: {value: new T.Vector3()},
      uBox: {value: new T.Vector3(boxX, boxY, boxZ)},
      uColor: {value: new T.Color(0xd2e1f0)},
      uOpacity: {value: 0},
      uWind: {value: new T.Vector3(-2.1, -21.0, 0.4)},
      uTrainVel: {value: new T.Vector3(0, 0, 0)},
      uInvCar: {value: new T.Matrix4()},
      uCarHalf: {value: new T.Vector3(1.65, 3.85, 10.2)},
      uCarFloor: {value: 0.9},
      uWidthRange: {value: new T.Vector2(widthMin, widthMax)},
      uLenRange: {value: new T.Vector2(lenMin, lenMax)},
      uStorm: {value: 0},
    },
    vertexShader: /* glsl */ `
      attribute vec3 aOffset;
      attribute vec4 aSeed;
      uniform float uTime;
      uniform vec3 uCamPos;
      uniform vec3 uBox;
      uniform vec3 uWind;
      uniform vec3 uTrainVel;
      uniform mat4 uInvCar;
      uniform vec3 uCarHalf;
      uniform float uCarFloor;
      uniform vec2 uWidthRange;
      uniform vec2 uLenRange;
      uniform float uStorm;
      varying vec2 vUv;
      varying float vAlpha;
      varying float vGlint;

      void main() {
        float speedMul = 0.72 + aSeed.x * 0.62;
        // Per-drop organic angle & cross-gust variation so rain never looks like rigid parallel lines
        float gustPhase = uTime * (0.9 + aSeed.y * 0.7) + aSeed.z * 6.2831;
        vec3 jitterWind = vec3(
          (aSeed.w - 0.5) * (2.2 + uStorm * 3.2) + sin(gustPhase) * (0.85 + uStorm * 1.4),
          0.0,
          (aSeed.y - 0.5) * (1.8 + uStorm * 2.4) + cos(gustPhase * 0.8) * (0.65 + uStorm * 1.1)
        );
        vec3 dropVel = uWind * speedMul + jitterWind;
        vec3 p = aOffset + dropVel * uTime;

        vec3 rel = mod(p - uCamPos + uBox * 0.5, uBox) - uBox * 0.5;
        vec3 world = uCamPos + rel;

        // Cull rain streaks inside the train car envelope
        vec3 localCar = (uInvCar * vec4(world, 1.0)).xyz;
        bool insideCar =
          abs(localCar.x) < uCarHalf.x &&
          localCar.y > uCarFloor - 0.4 &&
          localCar.y < uCarHalf.y &&
          abs(localCar.z) < uCarHalf.z;
        if (insideCar) {
          gl_Position = vec4(-2.0, -2.0, 0.0, 1.0);
          vUv = vec2(0.0);
          vAlpha = 0.0;
          vGlint = 0.0;
          return;
        }

        // Dampen train velocity contribution slightly so side-views don't turn rain into rigid horizontal lasers
        vec3 relVel = dropVel - uTrainVel * 0.42;
        float relSpeed = length(relVel);
        vec3 dir = relSpeed > 0.01 ? relVel / relSpeed : vec3(0.0, -1.0, 0.0);
        vec3 toCam = uCamPos - world;
        float dist = length(toCam);
        vec3 viewDir = dist > 0.001 ? toCam / dist : vec3(0.0, 0.0, 1.0);
        vec3 side = cross(dir, viewDir);
        float sideLen = length(side);
        side = sideLen > 0.001 ? side / sideLen : vec3(1.0, 0.0, 0.0);

        // Delicate, natural streak length & thickness
        float speedBoost = clamp(relSpeed / 22.0, 0.72, 1.65);
        float streakLen = mix(uLenRange.x, uLenRange.y, aSeed.y) * speedBoost * (1.0 + uStorm * 0.25);
        float distScale = clamp(dist * 0.019, 0.78, 2.15);
        float streakW = mix(uWidthRange.x, uWidthRange.y, aSeed.w) * distScale;

        vec3 corner = world + side * (position.x * streakW) + dir * (position.y * streakLen);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(corner, 1.0);

        vUv = position.xy + 0.5;
        vec3 boxNorm = abs(rel) / (uBox * 0.5);
        float edgeFade = 1.0 - smoothstep(0.68, 0.99, max(boxNorm.x, max(boxNorm.y, boxNorm.z)));
        float nearFade = smoothstep(1.5, 3.6, dist);
        float oblique = smoothstep(0.10, 0.38, sideLen);
        vAlpha = edgeFade * nearFade * oblique * (0.28 + 0.46 * aSeed.z);
        vGlint = aSeed.w;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying float vAlpha;
      varying float vGlint;

      void main() {
        if (vAlpha <= 0.004) discard;
        // Soft Gaussian-like horizontal profile
        float across = abs(vUv.x - 0.5) * 2.0;
        float maskX = pow(max(0.0, 1.0 - across), 1.65);
        // Tapered streak: bright leading head near vUv.y = 0.88, soft tail toward 0.0
        float head = smoothstep(1.0, 0.82, vUv.y);
        float tail = pow(clamp(vUv.y / 0.85, 0.0, 1.0), 1.35);
        float profile = maskX * head * tail;
        float a = profile * vAlpha * uOpacity;
        if (a < 0.008) discard;
        vec3 col = uColor * (0.9 + 0.25 * vGlint + 0.22 * smoothstep(0.65, 0.92, vUv.y));
        gl_FragColor = vec4(col, a);
      }
    `,
  })

  const mesh = new T.Mesh(geo, mat)
  mesh.frustumCulled = false
  mesh.renderOrder = 8
  mesh.visible = false
  return mesh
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
  private _wiperAngle = -0.18
  private prevWiperAngle = -0.18
  private _wetness = 0
  private _wiperActive = 0
  private readonly wiperBins = new Float32Array(WIPER_BINS).fill(1)

  get wiperAngle(): number {
    return this._wiperAngle
  }

  /** Normalized 0..1 wiper sweep position for post-processing shader sync. */
  get wiperStroke(): number {
    return Math.max(0, Math.min(1, (this._wiperAngle - WIPER_ANG_MIN) / (WIPER_ANG_MAX - WIPER_ANG_MIN)))
  }

  /** Smooth 0..1 glass wetness (builds up in rain/storm outside, dries gradually in tunnels). */
  get wetness(): number {
    return this._wetness
  }

  /** 0..1 wiper activity factor (1 when actively sweeping outside, 0 when parked). */
  get wiperActive(): number {
    return this._wiperActive
  }

  /** Elapsed simulation time in seconds for shader animation. */
  get clock(): number {
    return this.time
  }

  private snowNearField: T.Points
  private snowMidField: T.Points
  private snowFarField: T.Points
  private rainNearField: T.Mesh
  private rainFarField: T.Mesh

  private readonly microDrops: MicroDrop[] = []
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
    const gameHost = document.querySelector('#game')
    if (gameHost) {
      this.canvas.style.cssText =
        'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:1;opacity:1;display:none;'
      const viewEl = gameHost.querySelector('#view')
      if (viewEl && viewEl.nextSibling) gameHost.insertBefore(this.canvas, viewEl.nextSibling)
      else gameHost.appendChild(this.canvas)
    } else {
      this.canvas.style.cssText =
        'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:1;opacity:1;display:none;'
      document.body.appendChild(this.canvas)
    }
    this.ctx = this.canvas.getContext('2d')!

    this.snowNearField = makeSnowField(SNOW_NEAR_COUNT, 30, 16, 30, 5.2, 12.5, 18.0)
    this.snowMidField = makeSnowField(SNOW_MID_COUNT, 52, 22, 52, 3.6, 8.8, 12.0)
    this.snowFarField = makeSnowField(SNOW_FAR_COUNT, 112, 46, 112, 5.0, 11.0, 11.0)
    this.rainNearField = makeRainStreaks(RAIN_NEAR_COUNT, 36, 24, 36, 0.009, 0.017, 0.58, 1.25)
    this.rainFarField = makeRainStreaks(RAIN_FAR_COUNT, 92, 42, 92, 0.018, 0.032, 1.15, 2.25)

    this.snowNearField.name = 'seoul-3d-snow-near'
    this.snowMidField.name = 'seoul-3d-snow-mid'
    this.snowFarField.name = 'seoul-3d-snow-far'
    this.rainNearField.name = 'seoul-3d-rain-near'
    this.rainFarField.name = 'seoul-3d-rain-far'

    window.addEventListener('resize', this.onResize)
    this.resize()
  }

  attachScene(scene: T.Scene) {
    scene.add(
      this.snowNearField,
      this.snowMidField,
      this.snowFarField,
      this.rainNearField,
      this.rainFarField,
    )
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
    const isSnow = nextMode === 'snow'
    const isRain = nextMode === 'rain' || nextMode === 'storm' || nextMode === 'thunder'
    this.snowNearField.visible = isSnow
    this.snowMidField.visible = isSnow
    this.snowFarField.visible = isSnow
    this.rainNearField.visible = isRain
    this.rainFarField.visible = isRain
    if (!active) {
      this._lightning = 0
      this._wetness = 0
      this._wiperActive = 0
      this.bolt = null
      this.ctx.clearRect(0, 0, this.width, this.height)
    } else if (nextMode === 'storm' || nextMode === 'thunder') {
      this._lightning = nextMode === 'thunder' ? 1.0 : 0.75
      this.nextFlash = nextMode === 'thunder' ? 0.25 : 2.5
    } else {
      this._lightning = 0
      this.bolt = null
    }
    if (!isRain) this._wetness = 0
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
    this.windStreaks.length = 0

    const {width, height, dpr} = this
    const areaScale = Math.min(1.6, Math.max(0.75, (window.innerWidth * window.innerHeight) / (1280 * 720)))
    const microCount = 240
    const windCount = Math.round(130 * areaScale)

    for (let i = 0; i < microCount; i++) {
      this.microDrops.push({
        u: Math.random(),
        v: Math.random(),
        r: (Math.random() * 1.4 + 0.55) * dpr,
        phase: Math.random() * Math.PI * 2,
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
    const outside = frame.outside !== undefined ? frame.outside : frame.inTunnel ? 0 : 1
    const show = outside > 0.02

    this.snowNearField.visible = isSnow && show
    this.snowMidField.visible = isSnow && show
    this.snowFarField.visible = isSnow && show
    this.rainNearField.visible = isRain && show
    this.rainFarField.visible = isRain && show
    if (!show) return

    const camPos = frame.camera.position
    const speed = frame.speed
    frame.car.updateMatrixWorld()
    this._invCar.copy(frame.car.matrixWorld).invert()
    this._carForward.set(0, 0, -1).applyQuaternion(frame.car.quaternion).multiplyScalar(speed)

    const carHalfX = frame.train.width * 0.5 + 0.18
    const carHalfY = frame.train.height + 0.15
    const carHalfZ = frame.train.length * 0.5 + 0.22
    const carFloor = frame.train.floor

    if (isSnow) {
      const colHex = frame.lamps > 0.45 ? 0xd2e1f2 : 0xf6f9fe
      const layers: [T.Points, number, number][] = [
        [this.snowNearField, 0.88, 1.0],
        [this.snowMidField, 0.94, 0.92],
        [this.snowFarField, 0.72, 0.78],
      ]
      for (const [field, alpha, windScale] of layers) {
        const mat = field.material as T.ShaderMaterial
        mat.uniforms.uTime.value = this.time
        mat.uniforms.uCamPos.value.copy(camPos)
        mat.uniforms.uPixelRatio.value = this.dpr
        mat.uniforms.uOpacity.value = alpha * outside
        mat.uniforms.uWind.value.set(
          (0.62 + speed * 0.03) * windScale,
          -(1.35 + speed * 0.015) * windScale,
          0.24 * windScale,
        )
        mat.uniforms.uTrainVel.value.copy(this._carForward)
        mat.uniforms.uInvCar.value.copy(this._invCar)
        mat.uniforms.uCarHalf.value.set(carHalfX, carHalfY, carHalfZ)
        mat.uniforms.uCarFloor.value = carFloor
        mat.uniforms.uColor.value.setHex(colHex)
      }
    } else if (isRain) {
      const isStorm = this.mode === 'storm' || this.mode === 'thunder'
      const stormVal = isStorm ? 1.0 : 0.0
      const colHex =
        this._lightning > 0.05
          ? 0xf0f6ff
          : frame.lamps > 0.45
            ? 0xaec2da
            : 0xdce8f4

      const layers: [T.Mesh, number][] = [
        [this.rainNearField, isStorm ? 0.62 : 0.46],
        [this.rainFarField, isStorm ? 0.44 : 0.30],
      ]
      for (const [mesh, alpha] of layers) {
        const mat = mesh.material as T.ShaderMaterial
        mat.uniforms.uTime.value = this.time
        mat.uniforms.uCamPos.value.copy(camPos)
        mat.uniforms.uOpacity.value = alpha * outside
        mat.uniforms.uWind.value.set(isStorm ? -5.2 : -2.0, isStorm ? -25.5 : -19.5, isStorm ? 0.8 : 0.25)
        mat.uniforms.uTrainVel.value.copy(this._carForward)
        mat.uniforms.uInvCar.value.copy(this._invCar)
        mat.uniforms.uCarHalf.value.set(carHalfX, carHalfY, carHalfZ)
        mat.uniforms.uCarFloor.value = carFloor
        mat.uniforms.uStorm.value = stormVal
        mat.uniforms.uColor.value.setHex(colHex)
      }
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

  private wiperAngleFromPhase(phase: number): number {
    const s = Math.sin(phase)
    const eased = Math.sign(s) * Math.pow(Math.abs(s), 0.78)
    return -0.14 + eased * 0.64
  }

  private updateWiperMemory(dt: number, sweeping: boolean, inTunnel: boolean) {
    const refillRate = inTunnel
      ? 0.0
      : this.mode === 'storm' || this.mode === 'thunder'
        ? 0.42
        : this.mode === 'rain'
          ? 0.25
          : 0.18
    for (let i = 0; i < WIPER_BINS; i++) {
      this.wiperBins[i] = Math.min(1, this.wiperBins[i] + refillRate * dt)
    }
    if (!sweeping) return
    const a0 = Math.min(this.prevWiperAngle, this._wiperAngle)
    const a1 = Math.max(this.prevWiperAngle, this._wiperAngle)
    for (let i = 0; i < WIPER_BINS; i++) {
      const binAng = WIPER_ANG_MIN + ((i + 0.5) / WIPER_BINS) * (WIPER_ANG_MAX - WIPER_ANG_MIN)
      if (binAng >= a0 - 0.06 && binAng <= a1 + 0.06) {
        this.wiperBins[i] = 0
      }
    }
  }

  /** Returns 0 (freshly wiped clean) .. 1 (fully wet / outside wiper arc). */
  private wiperVisibility(u: number, v: number): number {
    let minVis = 1
    for (const anchorU of [0.27, 0.73]) {
      const dx = u - anchorU
      const dy = v
      const r = Math.hypot(dx, dy)
      if (r > 0.08 && r < 0.76) {
        const ang = Math.atan2(dx, dy)
        if (ang >= WIPER_ANG_MIN && ang <= WIPER_ANG_MAX) {
          const idx = Math.max(
            0,
            Math.min(WIPER_BINS - 1, Math.floor(((ang - WIPER_ANG_MIN) / (WIPER_ANG_MAX - WIPER_ANG_MIN)) * WIPER_BINS)),
          )
          const edgeFade = Math.min(1, Math.max(0, (0.76 - r) / 0.06))
          const vis = 1 - edgeFade * (1 - this.wiperBins[idx])
          if (vis < minVis) minVis = vis
        }
      }
    }
    return minVis
  }

  private drawWiperArcHint(pane: GlassPane, isSnow = false) {
    const {ctx, dpr} = this
    const tmp = {sx: 0, sy: 0, scale: 1}
    for (const anchorU of [0.27, 0.73]) {
      const arcPts: {sx: number; sy: number}[] = []
      for (let k = 0; k <= 18; k++) {
        const a = -0.78 + (1.32 * k) / 18
        const au = anchorU + Math.sin(a) * 0.76 * 0.58
        const av = Math.cos(a) * 0.76
        if (this.projectPaneUV(pane, au, av, tmp)) arcPts.push({sx: tmp.sx, sy: tmp.sy})
      }
      if (arcPts.length > 2) {
        ctx.save()
        ctx.beginPath()
        ctx.moveTo(arcPts[0].sx, arcPts[0].sy)
        for (let k = 1; k < arcPts.length; k++) ctx.lineTo(arcPts[k].sx, arcPts[k].sy)
        ctx.strokeStyle = isSnow ? 'rgba(235, 244, 255, 0.11)' : 'rgba(216, 230, 244, 0.09)'
        ctx.lineWidth = Math.max(1.2, 2.0 * dpr)
        ctx.stroke()
        ctx.restore()
      }
    }
  }

  private drawWindowSnow(inTunnel: boolean, lamps: number, isCab: boolean) {
    const {ctx, width, height, time} = this
    const frostAlpha = lamps > 0.4 ? 0.018 : 0.024
    ctx.fillStyle = `rgba(218, 232, 246, ${frostAlpha})`
    ctx.fillRect(0, 0, width, height)

    const pt = {sx: 0, sy: 0, scale: 1}
    for (let p = 0; p < this.visiblePanes.length; p++) {
      const pane = this.visiblePanes[p]
      const seedU = (pane.id * 0.37) % 1
      const seedV = (pane.id * 0.61) % 1
      for (let i = 0; i < Math.min(110, this.microDrops.length); i++) {
        const d = this.microDrops[i]
        const u = (d.u + seedU) % 1
        const v = (d.v + seedV) % 1
        const wipeMul = isCab && pane.isFront && !inTunnel ? this.wiperVisibility(u, v) : 1
        if (wipeMul < 0.08) continue
        if (!this.projectPaneUV(pane, u, v, pt)) continue
        const r = Math.max(1.1, d.r * 1.25 * pt.scale)
        const baseA = (0.28 + 0.24 * Math.sin(time * 0.8 + d.phase)) * (lamps > 0.4 ? 0.68 : 0.92) * wipeMul
        // Soft outer halo + crisp icy center
        ctx.beginPath()
        ctx.arc(pt.sx, pt.sy, r * 1.75, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(224, 238, 252, ${baseA * 0.26})`
        ctx.fill()
        ctx.beginPath()
        ctx.arc(pt.sx, pt.sy, r * 0.8, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(246, 250, 255, ${baseA * 0.82})`
        ctx.fill()
      }
      if (isCab && pane.isFront && !inTunnel) {
        this.drawWiperArcHint(pane, true)
      }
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
      ctx.fillStyle = lamps > 0.4 ? 'rgba(170, 184, 200, 0.03)' : 'rgba(220, 228, 225, 0.035)'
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
      grad.addColorStop(0.5, `rgba(240, 246, 250, ${w.alpha * (interior ? 1.15 : 0.85)})`)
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
    const dt = Math.min(frame.dt || 1 / 60, 0.05)
    if (
      this.mode !== 'rain' &&
      this.mode !== 'wind' &&
      this.mode !== 'storm' &&
      this.mode !== 'thunder' &&
      this.mode !== 'snow'
    ) {
      this.snowNearField.visible = false
      this.snowMidField.visible = false
      this.snowFarField.visible = false
      this.rainNearField.visible = false
      this.rainFarField.visible = false
      this._wetness = Math.max(0, this._wetness - dt * 0.45)
      this._wiperActive = Math.max(0, this._wiperActive - dt * 2)
      this._wiperAngle += (-0.18 - this._wiperAngle) * Math.min(1, dt * 4)
      return
    }

    this.time += dt
    this.update3DField(frame)

    const inUnderground = frame.underground !== undefined ? frame.underground : frame.inTunnel
    const isRainMode = this.mode === 'rain' || this.mode === 'storm' || this.mode === 'thunder'
    const isStorm = this.mode === 'storm' || this.mode === 'thunder'

    // Smooth glass wetness: accumulates only when outside & uncovered (not under station roof or tunnel)
    const targetWet = isRainMode && !inUnderground && !frame.inTunnel ? (isStorm ? 1.0 : 0.78) : 0.0
    const wetRate = targetWet > this._wetness ? (isStorm ? 0.65 : 0.42) : 0.25
    this._wetness += (targetWet - this._wetness) * Math.min(1, dt * wetRate)

    const sweeping = !inUnderground && (isRainMode || this.mode === 'snow')
    this.prevWiperAngle = this._wiperAngle
    if (sweeping) {
      const wSpd = isStorm ? 4.4 : this.mode === 'rain' ? 2.5 : 1.75
      this.wiperPhase += dt * wSpd
      this._wiperAngle = this.wiperAngleFromPhase(this.wiperPhase)
      this._wiperActive = Math.min(1, this._wiperActive + dt * 3.5)
    } else {
      this._wiperAngle += (-0.18 - this._wiperAngle) * Math.min(1, dt * 4)
      this._wiperActive = Math.max(0, this._wiperActive - dt * 2.0)
    }
    this.updateWiperMemory(dt, sweeping, frame.inTunnel)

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
      // Only 3D falling rain streaks + GPU windshield refraction (no static 2D canvas streaks)
    } else if (this.mode === 'snow') {
      if (interior) this.drawWindowSnow(inTunnel, lamps, isCab)
    } else if (this.mode === 'storm' || this.mode === 'thunder') {
      const isThunder = this.mode === 'thunder'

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
            this._lightning * (interior ? (isThunder ? 0.34 : 0.22) : isThunder ? 0.46 : 0.32)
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
    for (const obj of [
      this.snowNearField,
      this.snowMidField,
      this.snowFarField,
      this.rainNearField,
      this.rainFarField,
    ]) {
      obj.removeFromParent()
      obj.geometry.dispose()
      ;(obj.material as T.Material).dispose()
    }
    this.canvas.remove()
  }
}
