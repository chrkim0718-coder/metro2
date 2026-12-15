import * as T from 'three'
import type {EnvParams} from './timeofday.ts'

const SUN_AZIMUTH = 0.72 // SW-W afternoon / Han River sun bearing

function makeNoiseTexture(size = 256): T.DataTexture {
  const data = new Uint8Array(size * size * 4)
  let seed = 1337
  const rand = () => {
    seed = (seed * 16807) % 2147483647
    return (seed - 1) / 2147483646
  }
  const grid = (res: number) => {
    const g = new Float32Array(res * res)
    for (let i = 0; i < g.length; i++) g[i] = rand()
    return (u: number, v: number) => {
      const x = ((u % 1) + 1) % 1 * res
      const y = ((v % 1) + 1) % 1 * res
      const x0 = Math.floor(x) % res
      const y0 = Math.floor(y) % res
      const x1 = (x0 + 1) % res
      const y1 = (y0 + 1) % res
      const fx = x - Math.floor(x)
      const fy = y - Math.floor(y)
      const sx = fx * fx * (3 - 2 * fx)
      const sy = fy * fy * (3 - 2 * fy)
      const a = g[y0 * res + x0]
      const b = g[y0 * res + x1]
      const c = g[y1 * res + x0]
      const d = g[y1 * res + x1]
      return (a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy
    }
  }
  const f1 = grid(8), f2 = grid(16), f3 = grid(32), f4 = grid(64)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size
      const v = y / size
      const r = f1(u, v) * 0.55 + f2(u, v) * 0.30 + f3(u, v) * 0.15
      const g = f2(u + 0.17, v + 0.43) * 0.5 + f3(u, v) * 0.35 + f4(u, v) * 0.15
      const b = f3(u + 0.61, v + 0.11) * 0.6 + f4(u, v) * 0.4
      const idx = (y * size + x) * 4
      data[idx] = Math.round(r * 255)
      data[idx + 1] = Math.round(g * 255)
      data[idx + 2] = Math.round(b * 255)
      data[idx + 3] = 255
    }
  }
  const tex = new T.DataTexture(data, size, size, T.RGBAFormat)
  tex.wrapS = T.RepeatWrapping
  tex.wrapT = T.RepeatWrapping
  tex.magFilter = T.LinearFilter
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.needsUpdate = true
  return tex
}

export class SkyAtmosphere {
  readonly dome: T.Mesh
  private readonly mat: T.ShaderMaterial
  private readonly noiseTex: T.DataTexture
  private readonly dir = new T.Vector3()
  private readonly sunFlat = new T.Vector2(Math.sin(SUN_AZIMUTH), Math.cos(SUN_AZIMUTH))

  constructor(scene: T.Scene) {
    this.noiseTex = makeNoiseTexture(256)
    this.mat = new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      depthTest: true,
      fog: false,
      uniforms: {
        uSunDir: {value: new T.Vector3(0, 0.25, 1)},
        uSunFlat: {value: this.sunFlat},
        uSunColor: {value: new T.Color(0xfff4e5)},
        uSunVisible: {value: 1.0},
        uZenith: {value: new T.Color(0x2b64b8)},
        uMid: {value: new T.Color(0x7aa9dc)},
        uHorizonSun: {value: new T.Color(0xd4e6f7)},
        uHorizonAway: {value: new T.Color(0xc4dbf0)},
        uGlow: {value: new T.Color(0xfff0d6)},
        uGlowStrength: {value: 0.4},
        uFogSun: {value: new T.Color(0xcde0f0)},
        uFogAway: {value: new T.Color(0xbed3e8)},
        uCloudLit: {value: new T.Color(0xffffff)},
        uCloudShade: {value: new T.Color(0x94a7bf)},
        uCloudAmount: {value: 0.4},
        uCloudShift: {value: new T.Vector2(0, 0)},
        uStars: {value: 0.0},
        uTime: {value: 0.0},
        uSkyScale: {value: 1.0},
        uLightning: {value: 0.0},
        uNoise: {value: this.noiseTex},
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = position;
          vec4 mv = modelViewMatrix * vec4(position, 0.0);
          vec4 clip = projectionMatrix * vec4(mv.xyz, 1.0);
          gl_Position = vec4(clip.xy, clip.w, clip.w);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uSunDir;
        uniform vec2 uSunFlat;
        uniform vec3 uSunColor;
        uniform float uSunVisible;
        uniform vec3 uZenith;
        uniform vec3 uMid;
        uniform vec3 uHorizonSun;
        uniform vec3 uHorizonAway;
        uniform vec3 uGlow;
        uniform float uGlowStrength;
        uniform vec3 uFogSun;
        uniform vec3 uFogAway;
        uniform vec3 uCloudLit;
        uniform vec3 uCloudShade;
        uniform float uCloudAmount;
        uniform vec2 uCloudShift;
        uniform float uStars;
        uniform float uTime;
        uniform float uSkyScale;
        uniform float uLightning;
        uniform sampler2D uNoise;

        varying vec3 vDir;

        vec3 hazeColor(vec3 rd) {
          vec2 flatDir = normalize(rd.xz + vec2(1e-5, 0.0));
          float toward = max(dot(flatDir, uSunFlat), 0.0);
          float side = pow(toward, 3.0);
          vec3 base = mix(uFogAway, uFogSun, side);
          float mu = max(dot(rd, uSunDir), 0.0);
          base += uGlow * (pow(mu, 7.0) * 0.2 + pow(mu, 48.0) * 0.45) * uGlowStrength;
          return base;
        }

        float cloudDensity(vec2 p) {
          float a = texture2D(uNoise, p).r;
          float b = texture2D(uNoise, p * 3.17 + vec2(0.31, 0.77)).g;
          float c = texture2D(uNoise, p * 9.3).b;
          return a * 0.68 + b * 0.24 + c * 0.08;
        }

        void main() {
          vec3 rd = normalize(vDir);
          float el = rd.y;
          float up = max(el, 0.0);
          vec2 flatDir = normalize(rd.xz + vec2(1e-5, 0.0));
          float side = pow(max(dot(flatDir, uSunFlat) * 0.5 + 0.5, 0.0), 3.2);
          vec3 horizon = mix(uHorizonAway, uHorizonSun, side);
          vec3 col = mix(horizon, uMid, smoothstep(0.0, 0.24, up));
          col = mix(col, uZenith, smoothstep(0.08, 0.78, up));

          float mu = max(dot(rd, uSunDir), 0.0);
          float glare = pow(mu, 5.0) * 0.2 + pow(mu, 28.0) * 0.42 + pow(mu, 240.0) * 1.1;
          col += uGlow * glare * uGlowStrength;
          col += uGlow * exp(up * -13.0) * side * 0.22 * uGlowStrength;

          // Fair-weather / storm cumulus clouds
          vec2 proj = rd.xz / (up + 0.11);
          vec2 p = proj * 0.115 + uCloudShift;
          float d0 = cloudDensity(p);
          float d1 = cloudDensity(p + uSunFlat * 0.012);
          float cover = uCloudAmount;
          float body = smoothstep(0.74 - cover * 0.34, 0.90 - cover * 0.26, d0);
          float lit = clamp((d0 - d1) * 7.0 + 0.45, 0.0, 1.0);
          float thin = body * (1.0 - body) * 4.0;
          vec3 cumulus = mix(uCloudShade, uCloudLit, lit);
          cumulus += uGlow * (pow(mu, 10.0) * thin * 1.5 + pow(mu, 3.0) * 0.1) * uGlowStrength;
          float fade = smoothstep(0.012, 0.2, up);
          col = mix(col, cumulus, body * fade * 0.92);

          // High cirrus streaks
          vec2 q = proj * vec2(0.032, 0.115) + uCloudShift * 0.4 + vec2(0.37, 0.13);
          float streak = texture2D(uNoise, q).g * 0.7 + texture2D(uNoise, q * 4.1).b * 0.3;
          float veil = smoothstep(0.56, 0.86, streak) * smoothstep(0.05, 0.3, up) * 0.5 * (1.0 - body);
          col = mix(col, uCloudLit * 1.08 + uGlow * pow(mu, 4.0) * 0.35 * uGlowStrength, veil);

          // Low cloud bars
          float reach = up + 0.085;
          float along = dot(rd.xz, uSunFlat) / reach;
          float across = (rd.x * uSunFlat.y - rd.z * uSunFlat.x) / reach;
          vec2 drift = uCloudShift * 0.55;
          float field = texture2D(uNoise, vec2(across * 0.042, along * 0.21) + drift).g * 0.68
            + texture2D(uNoise, vec2(across * 0.15, along * 0.62) + drift * 1.6 + vec2(0.43, 0.29)).b * 0.32;
          float barBody = smoothstep(0.545, 0.72, field);
          float band = smoothstep(0.03, 0.085, up) * smoothstep(0.46, 0.17, up);
          vec3 burning = uCloudLit * 1.1 + uGlow * (pow(mu, 3.0) * 0.42 + pow(mu, 16.0) * 0.75) * uGlowStrength;
          vec3 dull = mix(col, uCloudShade, 0.42);
          vec3 bar = mix(dull, burning, smoothstep(0.6, 0.76, field));
          col = mix(col, bar, barBody * band * 0.78);

          // Meet horizon haze seamlessly
          col = mix(hazeColor(rd), col, smoothstep(0.0, 0.075, up));
          col = mix(col, hazeColor(rd), step(el, 0.0));

          // Sun disc & lens halo
          float ang = length(rd - uSunDir);
          float core = exp(-ang * ang / (0.0082 * 0.0082)) * 14.0;
          float halo = exp(-ang / 0.019) * 1.8 + exp(-ang / 0.075) * 0.35;
          vec3 tint = mix(uSunColor, vec3(1.0, 0.93, 0.82), exp(-ang * 70.0) * 0.55);
          col += tint * (core + halo) * uSunVisible * smoothstep(-0.004, 0.006, el) * (1.0 - smoothstep(0.55, 0.96, cover) * 0.88);

          // Twinkling stars at night
          if (uStars > 0.01) {
            vec3 cell = rd * 380.0;
            float h = fract(sin(dot(floor(cell), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
            float dotShape = smoothstep(0.38, 0.0, length(fract(cell) - 0.5));
            float twinkle = sin(uTime * 2.3 + h * 400.0) * 0.25 + 0.75;
            col += vec3(0.75, 0.82, 1.0) * smoothstep(0.9965, 1.0, h) * dotShape * twinkle * uStars * smoothstep(0.06, 0.35, up) * 1.4;
          }

          // Lightning flash in clouds
          if (uLightning > 0.001) {
            col += vec3(0.72, 0.82, 1.0) * uLightning * (0.4 + 0.6 * body) * smoothstep(0.0, 0.25, up);
          }

          col *= uSkyScale;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
    this.dome = new T.Mesh(new T.SphereGeometry(1, 48, 24), this.mat)
    this.dome.frustumCulled = false
    this.dome.renderOrder = -10
    this.dome.name = 'seoul-sky-dome'
    scene.add(this.dome)
  }

  get sunDirection(): T.Vector3 {
    return this.dir
  }

  apply(p: EnvParams, dt: number, skyFactor: number, lightning = 0) {
    this.dome.visible = skyFactor > 0.002
    const el = (p.sunElevation * Math.PI) / 180
    this.dir.set(Math.sin(SUN_AZIMUTH) * Math.cos(el), Math.sin(el), Math.cos(SUN_AZIMUTH) * Math.cos(el))
    const u = this.mat.uniforms
    u.uSunDir.value.copy(this.dir)
    u.uSunColor.value.copy(p.sunColor)
    u.uSunVisible.value = Math.max(0, Math.min(1, (p.sunElevation + 1) / 2))
    u.uZenith.value.copy(p.skyZenith)
    u.uMid.value.copy(p.skyMid)
    u.uHorizonSun.value.copy(p.skyHorizonSun).multiplyScalar(1.08)
    u.uHorizonAway.value.copy(p.skyHorizonAway)
    u.uGlow.value.copy(p.skyGlow)
    u.uGlowStrength.value = p.glow
    u.uFogSun.value.copy(p.fogSun)
    u.uFogAway.value.copy(p.fogAway)
    u.uCloudLit.value.copy(p.cloudLit)
    u.uCloudShade.value.copy(p.cloudShade)
    u.uCloudAmount.value = p.cloudAmount
    u.uStars.value = p.stars
    u.uSkyScale.value = skyFactor
    u.uLightning.value = lightning
    u.uTime.value += dt
    u.uCloudShift.value.x = (u.uCloudShift.value.x + dt * 0.0018) % 10
    u.uCloudShift.value.y = (u.uCloudShift.value.y + dt * 0.0007) % 10
  }

  dispose() {
    this.dome.geometry.dispose()
    this.mat.dispose()
    this.noiseTex.dispose()
  }
}
