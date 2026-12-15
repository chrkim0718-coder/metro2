import {
  CROWD_PRESETS,
  DENSITY_MULTIPLIER,
  PASSENGER_LIMITS,
  type ArchetypeId,
  type CrowdPreset,
  type PassengerDensity,
} from './PassengerConfig.ts'

export type StationTier = 'quiet' | 'normal' | 'busy' | 'transfer'

export interface StationPassengerProfile {
  tier: StationTier
  baseCount: [number, number]
  weights: Partial<Record<ArchetypeId, number>>
}

const TIER_COUNTS: Record<StationTier, [number, number]> = {
  quiet: [6, 10],
  normal: [12, 20],
  busy: [22, 34],
  transfer: [35, 48],
}

const DEFAULT_WEIGHTS: Record<ArchetypeId, number> = {
  office_male: 20,
  office_female: 18,
  student: 10,
  college: 14,
  casual: 20,
  senior: 10,
  tourist: 4,
  child: 4,
}

/**
 * Station atmosphere presets for Seoul Metro Line 2.
 * These are stylized game-design weights (not official ridership statistics).
 */
export const STATION_PASSENGER_PROFILES: Record<string, StationPassengerProfile> = {
  // Major transfer & downtown hubs (35~50)
  강남: {
    tier: 'transfer',
    baseCount: [36, 48],
    weights: { office_male: 30, office_female: 28, casual: 18, college: 10, tourist: 6, senior: 5, student: 2, child: 1 },
  },
  홍대입구: {
    tier: 'transfer',
    baseCount: [35, 46],
    weights: { college: 32, casual: 22, tourist: 18, student: 12, office_female: 7, office_male: 5, child: 2, senior: 2 },
  },
  잠실: {
    tier: 'transfer',
    baseCount: [35, 47],
    weights: { casual: 26, child: 12, office_female: 16, office_male: 16, tourist: 12, college: 8, student: 5, senior: 5 },
  },
  신도림: {
    tier: 'transfer',
    baseCount: [38, 50],
    weights: { office_male: 28, office_female: 24, casual: 20, college: 11, senior: 9, student: 5, child: 2, tourist: 1 },
  },
  사당: {
    tier: 'transfer',
    baseCount: [34, 44],
    weights: { office_male: 26, office_female: 22, casual: 20, college: 14, senior: 10, student: 5, child: 2, tourist: 1 },
  },
  시청: {
    tier: 'transfer',
    baseCount: [32, 42],
    weights: { office_male: 30, office_female: 26, tourist: 14, casual: 14, senior: 8, college: 5, student: 2, child: 1 },
  },
  삼성: {
    tier: 'transfer',
    baseCount: [34, 44],
    weights: { office_male: 32, office_female: 28, tourist: 12, casual: 14, college: 7, senior: 4, student: 2, child: 1 },
  },
  구로디지털단지: {
    tier: 'transfer',
    baseCount: [32, 42],
    weights: { office_male: 34, office_female: 28, casual: 18, college: 10, senior: 5, student: 3, child: 1, tourist: 1 },
  },

  // Busy stations (20~35)
  성수: {
    tier: 'busy',
    baseCount: [24, 34],
    weights: { office_male: 24, office_female: 24, college: 18, casual: 18, tourist: 10, senior: 3, student: 2, child: 1 },
  },
  서울대입구: {
    tier: 'busy',
    baseCount: [24, 34],
    weights: { college: 36, student: 20, casual: 18, office_male: 10, office_female: 9, senior: 5, child: 1, tourist: 1 },
  },
  건대입구: {
    tier: 'busy',
    baseCount: [26, 35],
    weights: { college: 32, casual: 22, student: 14, office_male: 12, office_female: 12, tourist: 4, senior: 3, child: 1 },
  },
  신촌: {
    tier: 'busy',
    baseCount: [24, 34],
    weights: { college: 38, student: 16, casual: 18, tourist: 10, office_female: 8, office_male: 6, senior: 3, child: 1 },
  },
  을지로입구: {
    tier: 'busy',
    baseCount: [24, 34],
    weights: { office_male: 30, office_female: 26, tourist: 18, casual: 14, college: 6, senior: 4, student: 1, child: 1 },
  },
  선릉: {
    tier: 'busy',
    baseCount: [26, 35],
    weights: { office_male: 34, office_female: 30, casual: 16, college: 8, senior: 6, student: 3, tourist: 2, child: 1 },
  },
  역삼: {
    tier: 'busy',
    baseCount: [24, 33],
    weights: { office_male: 35, office_female: 30, casual: 16, college: 8, senior: 5, student: 3, tourist: 2, child: 1 },
  },
  교대: {
    tier: 'busy',
    baseCount: [24, 33],
    weights: { office_male: 28, office_female: 24, college: 16, casual: 16, senior: 10, student: 4, child: 1, tourist: 1 },
  },
  신림: {
    tier: 'busy',
    baseCount: [25, 34],
    weights: { college: 24, casual: 24, office_male: 18, office_female: 16, student: 10, senior: 6, child: 1, tourist: 1 },
  },
  왕십리: {
    tier: 'busy',
    baseCount: [22, 32],
    weights: { college: 22, office_male: 20, office_female: 18, casual: 20, student: 10, senior: 7, child: 2, tourist: 1 },
  },
  합정: {
    tier: 'busy',
    baseCount: [22, 32],
    weights: { college: 26, casual: 24, office_female: 16, office_male: 14, tourist: 10, student: 6, senior: 3, child: 1 },
  },
  당산: {
    tier: 'busy',
    baseCount: [22, 30],
    weights: { office_male: 26, office_female: 24, casual: 22, college: 12, senior: 10, student: 4, child: 1, tourist: 1 },
  },
  동대문역사문화공원: {
    tier: 'busy',
    baseCount: [22, 32],
    weights: { tourist: 28, casual: 24, office_female: 14, office_male: 12, college: 12, senior: 6, child: 2, student: 2 },
  },
  강변: {
    tier: 'busy',
    baseCount: [20, 30],
    weights: { tourist: 22, casual: 26, office_male: 14, office_female: 14, college: 10, senior: 8, child: 4, student: 2 },
  },

  // Quieter stations (5~10)
  한양대: {
    tier: 'quiet',
    baseCount: [8, 13],
    weights: { college: 48, student: 16, casual: 14, office_male: 8, office_female: 8, senior: 4, child: 1, tourist: 1 },
  },
  종합운동장: {
    tier: 'quiet',
    baseCount: [7, 12],
    weights: { casual: 30, child: 10, college: 16, office_male: 14, office_female: 12, senior: 10, tourist: 4, student: 4 },
  },
  잠실나루: {
    tier: 'quiet',
    baseCount: [6, 10],
    weights: { casual: 26, senior: 20, child: 12, office_male: 14, office_female: 14, student: 8, college: 4, tourist: 2 },
  },
  상왕십리: {
    tier: 'quiet',
    baseCount: [7, 11],
    weights: { casual: 26, senior: 18, office_male: 18, office_female: 16, student: 10, college: 6, child: 5, tourist: 1 },
  },
  아현: {
    tier: 'quiet',
    baseCount: [6, 10],
    weights: { casual: 26, senior: 22, office_male: 16, office_female: 14, student: 10, college: 8, child: 3, tourist: 1 },
  },
  충정로: {
    tier: 'quiet',
    baseCount: [8, 12],
    weights: { office_male: 26, office_female: 22, casual: 22, senior: 14, college: 8, student: 5, child: 2, tourist: 1 },
  },
  문래: {
    tier: 'quiet',
    baseCount: [8, 13],
    weights: { college: 22, casual: 26, office_male: 20, office_female: 18, senior: 8, student: 3, tourist: 2, child: 1 },
  },
  대림: {
    tier: 'normal',
    baseCount: [14, 22],
    weights: { casual: 28, office_male: 22, office_female: 18, senior: 14, college: 8, student: 5, child: 3, tourist: 2 },
  },
}

export function getStationProfile(stationName: string): StationPassengerProfile {
  return STATION_PASSENGER_PROFILES[stationName] ?? {
    tier: 'normal',
    baseCount: TIER_COUNTS.normal,
    weights: DEFAULT_WEIGHTS,
  }
}

export function computeTargetPlatformCount(
  stationName: string,
  preset: CrowdPreset,
  density: PassengerDensity,
  rng: () => number
): number {
  const profile = getStationProfile(stationName)
  const crowd = CROWD_PRESETS.find(p => p.id === preset) ?? CROWD_PRESETS[1]
  const raw = profile.baseCount[0] + rng() * (profile.baseCount[1] - profile.baseCount[0])
  const scaled = Math.round(raw * crowd.platformMul * DENSITY_MULTIPLIER[density])
  return Math.max(2, Math.min(PASSENGER_LIMITS.maxPerPlatform, scaled))
}

export function pickArchetype(stationName: string, rng: () => number): ArchetypeId {
  const profile = getStationProfile(stationName)
  const entries = Object.entries({ ...DEFAULT_WEIGHTS, ...profile.weights }) as [ArchetypeId, number][]
  let total = 0
  for (const [, w] of entries) total += Math.max(0, w)
  let r = rng() * total
  for (const [id, w] of entries) {
    r -= Math.max(0, w)
    if (r <= 0) return id
  }
  return 'casual'
}
