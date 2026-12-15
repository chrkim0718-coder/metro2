import * as T from 'three'
import {clamp, mix, smoothstep} from '../lines.ts'
import type {Preferences} from '../ui.ts'
import type {LightMode} from './materials.ts'

export type TimePresetId = Preferences['light']
export type WeatherId = Preferences['weather']

export interface EnvParams {
  t: number
  sunElevation: number
  sunIntensity: number
  hemiIntensity: number
  groundFill: number
  fogDensity: number
  valleyDensity: number
  exposure: number
  lamps: number
  cloudAmount: number
  glow: number
  stars: number
  sunColor: T.Color
  skyZenith: T.Color
  skyMid: T.Color
  skyHorizonSun: T.Color
  skyHorizonAway: T.Color
  skyGlow: T.Color
  fogSun: T.Color
  fogAway: T.Color
  hemiSky: T.Color
  hemiGround: T.Color
  cloudLit: T.Color
  cloudShade: T.Color
}

interface RawKey {
  t: number
  sunElevation: number
  sunIntensity: number
  hemiIntensity: number
  groundFill: number
  fogDensity: number
  valleyDensity: number
  exposure: number
  lamps: number
  cloudAmount: number
  glow: number
  stars: number
  sunColor: number | T.Color
  skyZenith: number | T.Color
  skyMid: number | T.Color
  skyHorizonSun: number | T.Color
  skyHorizonAway: number | T.Color
  skyGlow: number | T.Color
  fogSun: number | T.Color
  fogAway: number | T.Color
  hemiSky: number | T.Color
  hemiGround: number | T.Color
  cloudLit: number | T.Color
  cloudShade: number | T.Color
}

const COLOR_KEYS = [
  'sunColor', 'skyZenith', 'skyMid', 'skyHorizonSun', 'skyHorizonAway', 'skyGlow',
  'fogSun', 'fogAway', 'hemiSky', 'hemiGround', 'cloudLit', 'cloudShade',
] as const

const NUMBER_KEYS = [
  'sunElevation', 'sunIntensity', 'hemiIntensity', 'groundFill', 'fogDensity',
  'valleyDensity', 'exposure', 'lamps', 'cloudAmount', 'glow', 'stars',
] as const

// Continuous 24-hour keyframes from seoultrain/src/render/timeofday.js
const KEYS: RawKey[] = [
  {
    t: 0.00, sunElevation: -18.0, sunIntensity: 0.20, hemiIntensity: 0.68, groundFill: 1.0, fogDensity: 0.00017, valleyDensity: 0.0013,
    exposure: 1.54, lamps: 1.0, cloudAmount: 0.38, glow: 0.18, stars: 0.94,
    sunColor: 0x6f80c2, skyZenith: 0x070f26, skyMid: 0x121d40, skyHorizonSun: 0x353657, skyHorizonAway: 0x162040, skyGlow: 0x343657,
    fogSun: 0x22263d, fogAway: 0x151e38, hemiSky: 0x2d3f75, hemiGround: 0x10121c, cloudLit: 0x343354, cloudShade: 0x10162d,
  },
  {
    t: 0.22, sunElevation: -3.5, sunIntensity: 0.42, hemiIntensity: 0.86, groundFill: 1.0, fogDensity: 0.00021, valleyDensity: 0.0020,
    exposure: 1.32, lamps: 0.85, cloudAmount: 0.46, glow: 0.72, stars: 0.28,
    sunColor: 0xff8c66, skyZenith: 0x1d2f5e, skyMid: 0x455186, skyHorizonSun: 0xd97362, skyHorizonAway: 0x47527d, skyGlow: 0xeb7858,
    fogSun: 0x8a5f6c, fogAway: 0x434d72, hemiSky: 0x5c6ea8, hemiGround: 0x27232c, cloudLit: 0xd97f72, cloudShade: 0x2c3457,
  },
  {
    t: 0.27, sunElevation: 4.5, sunIntensity: 3.6, hemiIntensity: 1.04, groundFill: 0.76, fogDensity: 0.00022, valleyDensity: 0.0023,
    exposure: 1.06, lamps: 0.18, cloudAmount: 0.46, glow: 1.15, stars: 0,
    sunColor: 0xffb36c, skyZenith: 0x4269a0, skyMid: 0x92a4bf, skyHorizonSun: 0xffc688, skyHorizonAway: 0xbdadc0, skyGlow: 0xffa860,
    fogSun: 0xe6a87c, fogAway: 0x9aa2b8, hemiSky: 0x9ab0db, hemiGround: 0x7a5c44, cloudLit: 0xffcf9e, cloudShade: 0x7d7d96,
  },
  {
    t: 0.38, sunElevation: 26.0, sunIntensity: 5.6, hemiIntensity: 1.18, groundFill: 0.56, fogDensity: 0.00016, valleyDensity: 0.0014,
    exposure: 0.92, lamps: 0.0, cloudAmount: 0.42, glow: 0.55, stars: 0,
    sunColor: 0xfff0d4, skyZenith: 0x356cb8, skyMid: 0x82add9, skyHorizonSun: 0xdae8f5, skyHorizonAway: 0xc2d8ed, skyGlow: 0xffe4bd,
    fogSun: 0xcbd9e8, fogAway: 0xb6cbe0, hemiSky: 0xb8d0ee, hemiGround: 0x8b7e65, cloudLit: 0xffffff, cloudShade: 0x8ea0b8,
  },
  {
    t: 0.50, sunElevation: 42.0, sunIntensity: 6.2, hemiIntensity: 1.24, groundFill: 0.52, fogDensity: 0.00015, valleyDensity: 0.0012,
    exposure: 0.88, lamps: 0.0, cloudAmount: 0.40, glow: 0.40, stars: 0,
    sunColor: 0xfff8eb, skyZenith: 0x2b64b8, skyMid: 0x7aa9dc, skyHorizonSun: 0xd4e6f7, skyHorizonAway: 0xc4dbf0, skyGlow: 0xfff0d6,
    fogSun: 0xcde0f0, fogAway: 0xbed3e8, hemiSky: 0xc4daf5, hemiGround: 0x8e836e, cloudLit: 0xffffff, cloudShade: 0x94a7bf,
  },
  {
    t: 0.66, sunElevation: 24.0, sunIntensity: 5.5, hemiIntensity: 1.14, groundFill: 0.58, fogDensity: 0.00017, valleyDensity: 0.0015,
    exposure: 0.94, lamps: 0.0, cloudAmount: 0.44, glow: 0.68, stars: 0,
    sunColor: 0xffe3b3, skyZenith: 0x3c6eb2, skyMid: 0x8caed0, skyHorizonSun: 0xebd9be, skyHorizonAway: 0xc7d2de, skyGlow: 0xffd194,
    fogSun: 0xd9cdb8, fogAway: 0xbac4d4, hemiSky: 0xb6cae6, hemiGround: 0x8c7858, cloudLit: 0xfff3de, cloudShade: 0x8e96ab,
  },
  {
    t: 0.76, sunElevation: 11.0, sunIntensity: 5.4, hemiIntensity: 1.0, groundFill: 0.64, fogDensity: 0.00019, valleyDensity: 0.0017,
    exposure: 0.98, lamps: 0.0, cloudAmount: 0.46, glow: 1.0, stars: 0,
    sunColor: 0xffc683, skyZenith: 0x537aa9, skyMid: 0xa8b2bb, skyHorizonSun: 0xf6cd98, skyHorizonAway: 0xe3cbac, skyGlow: 0xffbd72,
    fogSun: 0xe9bd8c, fogAway: 0xc3b1a6, hemiSky: 0xb3bbd2, hemiGround: 0x97744a, cloudLit: 0xffe0b6, cloudShade: 0x93929f,
  },
  {
    t: 0.81, sunElevation: 1.8, sunIntensity: 2.9, hemiIntensity: 1.12, groundFill: 0.84, fogDensity: 0.00022, valleyDensity: 0.0022,
    exposure: 1.12, lamps: 0.35, cloudAmount: 0.5, glow: 1.25, stars: 0,
    sunColor: 0xff7a34, skyZenith: 0x3d5880, skyMid: 0x8a8b92, skyHorizonSun: 0xff8c44, skyHorizonAway: 0x93809e, skyGlow: 0xff7a30,
    fogSun: 0xd57a52, fogAway: 0x7a7494, hemiSky: 0x978cb4, hemiGround: 0x77492f, cloudLit: 0xff8d58, cloudShade: 0x584f73,
  },
  {
    t: 0.84, sunElevation: -2.0, sunIntensity: 0.56, hemiIntensity: 0.9, groundFill: 1.0, fogDensity: 0.00022, valleyDensity: 0.002,
    exposure: 1.26, lamps: 0.82, cloudAmount: 0.5, glow: 0.85, stars: 0.12,
    sunColor: 0xff6a46, skyZenith: 0x233763, skyMid: 0x51598a, skyHorizonSun: 0xe8784e, skyHorizonAway: 0x5d628c, skyGlow: 0xf2663a,
    fogSun: 0x9c6366, fogAway: 0x51587c, hemiSky: 0x6674ae, hemiGround: 0x332a33, cloudLit: 0xe97a6a, cloudShade: 0x353a5c,
  },
  {
    t: 0.89, sunElevation: -6.5, sunIntensity: 0.28, hemiIntensity: 0.80, groundFill: 1.0, fogDensity: 0.00019, valleyDensity: 0.0016,
    exposure: 1.44, lamps: 1.0, cloudAmount: 0.44, glow: 0.42, stars: 0.65,
    sunColor: 0x7c8cc8, skyZenith: 0x0e1a3d, skyMid: 0x21305c, skyHorizonSun: 0x6a5374, skyHorizonAway: 0x25345c, skyGlow: 0x725270,
    fogSun: 0x423d59, fogAway: 0x243154, hemiSky: 0x41548e, hemiGround: 0x171824, cloudLit: 0x5c4c70, cloudShade: 0x1a2240,
  },
  {
    t: 0.95, sunElevation: -14.0, sunIntensity: 0.22, hemiIntensity: 0.72, groundFill: 1.0, fogDensity: 0.00017, valleyDensity: 0.0013,
    exposure: 1.52, lamps: 1.0, cloudAmount: 0.38, glow: 0.20, stars: 0.90,
    sunColor: 0x6f80c2, skyZenith: 0x070f26, skyMid: 0x121d40, skyHorizonSun: 0x353657, skyHorizonAway: 0x162040, skyGlow: 0x343657,
    fogSun: 0x22263d, fogAway: 0x151e38, hemiSky: 0x2d3f75, hemiGround: 0x10121c, cloudLit: 0x343354, cloudShade: 0x10162d,
  },
  {
    t: 1.00, sunElevation: -18.0, sunIntensity: 0.20, hemiIntensity: 0.68, groundFill: 1.0, fogDensity: 0.00017, valleyDensity: 0.0013,
    exposure: 1.54, lamps: 1.0, cloudAmount: 0.38, glow: 0.18, stars: 0.94,
    sunColor: 0x6f80c2, skyZenith: 0x070f26, skyMid: 0x121d40, skyHorizonSun: 0x353657, skyHorizonAway: 0x162040, skyGlow: 0x343657,
    fogSun: 0x22263d, fogAway: 0x151e38, hemiSky: 0x2d3f75, hemiGround: 0x10121c, cloudLit: 0x343354, cloudShade: 0x10162d,
  },
]

const LINEAR_KEYS = KEYS.map((k) => {
  const out: Record<string, unknown> = {...k}
  for (const name of COLOR_KEYS) out[name] = new T.Color(k[name] as number)
  return out
})

export interface TimePreset {
  id: TimePresetId
  t: number | null
  ko: string
  en: string
}

export const TIME_PRESETS: TimePreset[] = [
  {id: 'real', t: null, ko: '서울 시간 (KST)', en: 'Seoul time (KST)'},
  {id: 'sunrise', t: 0.27, ko: '일출', en: 'Sunrise'},
  {id: 'day', t: 0.50, ko: '낮 (정오)', en: 'Noon'},
  {id: 'golden', t: 0.77, ko: '노을', en: 'Golden hour'},
  {id: 'dusk', t: 0.81, ko: '일몰', en: 'Sunset'},
  {id: 'twilight', t: 0.85, ko: '황혼', en: 'Dusk'},
  {id: 'night', t: 0.95, ko: '밤', en: 'Night'},
]

export interface WeatherPreset {
  id: WeatherId
  ko: string
  en: string
  cloudAmount: number | null
  fogMul: number
  valleyMul: number
  sunMul: number
  hemiMul: number
  glowMul: number
}

export const WEATHER_PRESETS: WeatherPreset[] = [
  {id: 'clear', ko: '맑음', en: 'Clear', cloudAmount: null, fogMul: 1.0, valleyMul: 1.0, sunMul: 1.0, hemiMul: 1.0, glowMul: 1.0},
  {id: 'cloudy', ko: '구름 많음', en: 'Cloudy', cloudAmount: 0.82, fogMul: 1.25, valleyMul: 1.15, sunMul: 0.65, hemiMul: 1.15, glowMul: 0.78},
  {id: 'misty', ko: '한강 물안개', en: 'River Mist', cloudAmount: 0.56, fogMul: 2.2, valleyMul: 2.8, sunMul: 0.84, hemiMul: 1.08, glowMul: 1.32},
  {id: 'overcast', ko: '흐림', en: 'Overcast', cloudAmount: 0.96, fogMul: 1.75, valleyMul: 1.9, sunMul: 0.34, hemiMul: 1.28, glowMul: 0.45},
  {id: 'wind', ko: '바람', en: 'Windy', cloudAmount: 0.72, fogMul: 1.15, valleyMul: 1.1, sunMul: 0.82, hemiMul: 1.08, glowMul: 0.9},
  {id: 'rain', ko: '비', en: 'Rain', cloudAmount: 0.94, fogMul: 2.1, valleyMul: 2.3, sunMul: 0.28, hemiMul: 1.3, glowMul: 0.35},
  {id: 'storm', ko: '폭풍우', en: 'Storm', cloudAmount: 0.99, fogMul: 2.6, valleyMul: 2.9, sunMul: 0.16, hemiMul: 1.15, glowMul: 0.22},
  {id: 'thunder', ko: '뇌우·번개', en: 'Thunderstorm', cloudAmount: 1.0, fogMul: 2.8, valleyMul: 3.1, sunMul: 0.12, hemiMul: 1.05, glowMul: 0.18},
  {id: 'snow', ko: '눈', en: 'Snow', cloudAmount: 0.90, fogMul: 2.4, valleyMul: 2.5, sunMul: 0.42, hemiMul: 1.45, glowMul: 0.5},
]

export function resolveTimeValue(choice: TimePresetId): number {
  if (choice === 'real') {
    const date = new Date(Date.now() + 32400000)
    const hour = date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600
    return clamp(hour / 24, 0, 1)
  }
  const found = TIME_PRESETS.find((p) => p.id === choice)
  return found?.t ?? 0.5
}

export function lightModeFromParams(p: EnvParams): LightMode {
  if (p.lamps >= 0.55 || p.sunElevation < -1.5) return 'night'
  if (p.lamps >= 0.14 || p.sunElevation < 13) return 'dusk'
  return 'day'
}

export function createEnvParams(): EnvParams {
  return {
    t: 0.5,
    sunElevation: 42,
    sunIntensity: 6.2,
    hemiIntensity: 1.24,
    groundFill: 0.52,
    fogDensity: 0.00015,
    valleyDensity: 0.0012,
    exposure: 0.88,
    lamps: 0,
    cloudAmount: 0.4,
    glow: 0.4,
    stars: 0,
    sunColor: new T.Color(),
    skyZenith: new T.Color(),
    skyMid: new T.Color(),
    skyHorizonSun: new T.Color(),
    skyHorizonAway: new T.Color(),
    skyGlow: new T.Color(),
    fogSun: new T.Color(),
    fogAway: new T.Color(),
    hemiSky: new T.Color(),
    hemiGround: new T.Color(),
    cloudLit: new T.Color(),
    cloudShade: new T.Color(),
  }
}

export function evaluateTimeOfDay(t: number, out: EnvParams): EnvParams {
  const v = clamp(t, 0, 1)
  let i = 0
  while (i < LINEAR_KEYS.length - 2 && v > (LINEAR_KEYS[i + 1].t as number)) i++
  const a = LINEAR_KEYS[i]
  const b = LINEAR_KEYS[i + 1]
  const span = (b.t as number) - (a.t as number)
  const raw = span > 0 ? (v - (a.t as number)) / span : 0
  const f = smoothstep(0, 1, raw)
  const mixF = mix(raw, f, 0.35)
  for (const name of NUMBER_KEYS) {
    out[name] = mix(a[name] as number, b[name] as number, mixF)
  }
  for (const name of COLOR_KEYS) {
    out[name].copy(a[name] as T.Color).lerp(b[name] as T.Color, mixF)
  }
  out.t = v
  return out
}

export function applyWeatherToEnv(base: EnvParams, weatherId: WeatherId, out: EnvParams): EnvParams {
  const wx = WEATHER_PRESETS.find((w) => w.id === weatherId) ?? WEATHER_PRESETS[0]
  for (const name of NUMBER_KEYS) out[name] = base[name]
  for (const name of COLOR_KEYS) out[name].copy(base[name])
  out.t = base.t
  if (wx.cloudAmount !== null) out.cloudAmount = wx.cloudAmount
  out.fogDensity = base.fogDensity * wx.fogMul
  out.valleyDensity = base.valleyDensity * wx.valleyMul
  out.sunIntensity = base.sunIntensity * wx.sunMul
  out.hemiIntensity = base.hemiIntensity * wx.hemiMul
  out.glow = base.glow * wx.glowMul

  // Overcast/rain/storm/snow desaturate and cool/soften the sky slightly for realism
  if (weatherId === 'overcast' || weatherId === 'rain' || weatherId === 'storm' || weatherId === 'thunder') {
    const dim = weatherId === 'thunder' ? 0.58 : weatherId === 'storm' ? 0.66 : weatherId === 'rain' ? 0.74 : 0.84
    const hazeGray = new T.Color(0x7c8a98).lerp(base.fogAway, 0.45)
    out.skyZenith.lerp(hazeGray, 0.65).multiplyScalar(dim)
    out.skyMid.lerp(hazeGray, 0.68).multiplyScalar(dim + 0.05)
    out.skyHorizonSun.lerp(hazeGray, 0.6).multiplyScalar(dim + 0.08)
    out.skyHorizonAway.lerp(hazeGray, 0.65).multiplyScalar(dim + 0.05)
    out.fogSun.lerp(hazeGray, 0.6).multiplyScalar(dim + 0.06)
    out.fogAway.lerp(hazeGray, 0.65).multiplyScalar(dim + 0.04)
    out.cloudLit.lerp(hazeGray, 0.5).multiplyScalar(dim + 0.1)
    out.cloudShade.multiplyScalar(dim * 0.82)
    out.stars *= 0.05
  } else if (weatherId === 'snow') {
    const snowTint = new T.Color(0xc4d0dc).lerp(base.fogAway, 0.35)
    out.skyZenith.lerp(snowTint, 0.55)
    out.skyMid.lerp(snowTint, 0.6)
    out.skyHorizonSun.lerp(snowTint, 0.55)
    out.skyHorizonAway.lerp(snowTint, 0.6)
    out.fogSun.lerp(snowTint, 0.6)
    out.fogAway.lerp(snowTint, 0.6)
    out.stars *= 0.1
  }
  return out
}
