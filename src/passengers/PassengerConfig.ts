export type CrowdPreset = 'rush' | 'normal' | 'late'
export type PassengerDensity = 'low' | 'normal' | 'high'

export type ArchetypeId =
  | 'office_male'
  | 'office_female'
  | 'student'
  | 'college'
  | 'casual'
  | 'senior'
  | 'tourist'
  | 'child'

export type PassengerState =
  | 'idle'
  | 'walk'
  | 'run'
  | 'sit'
  | 'stand'
  | 'lookAround'
  | 'phone'
  | 'sleep'
  | 'board'
  | 'exit'
  | 'chat'
  | 'missed'

export type KenneyModelId =
  | 'character-male-a'
  | 'character-male-b'
  | 'character-male-c'
  | 'character-male-d'
  | 'character-female-a'
  | 'character-female-b'
  | 'character-female-c'
  | 'character-female-d'

export interface ArchetypeSpec {
  id: ArchetypeId
  labelKo: string
  labelEn: string
  models: KenneyModelId[]
  scaleRange: [number, number]
  widthScaleRange: [number, number]
  tints: number[]
  backpackChance: number
  briefcaseChance: number
  suitcaseChance: number
  glassesChance: number
  hatChance: number
  scarfChance: number
  phoneChance: number
  walkSpeed: [number, number]
}

export const KENNEY_MODELS: readonly KenneyModelId[] = [
  'character-male-a',
  'character-male-b',
  'character-male-c',
  'character-male-d',
  'character-female-a',
  'character-female-b',
  'character-female-c',
  'character-female-d',
]

export const CROWD_PRESETS: { id: CrowdPreset; ko: string; en: string; platformMul: number; trainFill: number }[] = [
  { id: 'rush', ko: '출근 시간', en: 'Rush hour', platformMul: 1.35, trainFill: 0.82 },
  { id: 'normal', ko: '일반 시간', en: 'Normal', platformMul: 1.0, trainFill: 0.48 },
  { id: 'late', ko: '심야 시간', en: 'Late night', platformMul: 0.42, trainFill: 0.22 },
]

export const DENSITY_MULTIPLIER: Record<PassengerDensity, number> = {
  low: 0.55,
  normal: 1.0,
  high: 1.4,
}

export const PASSENGER_LIMITS = {
  maxPerPlatform: 52,
  maxPerActiveCar: 28,
  maxPerOtherCar: 8,
  maxTotalPool: 160,
  minSpacing: 0.68,
  nearAnimDist: 28,
  farAnimDist: 60,
  cullDist: 145,
}

export const ARCHETYPES: Record<ArchetypeId, ArchetypeSpec> = {
  office_male: {
    id: 'office_male',
    labelKo: '직장인 남성',
    labelEn: 'Office Worker (M)',
    models: ['character-male-a', 'character-male-b', 'character-male-d'],
    scaleRange: [0.96, 1.05],
    widthScaleRange: [0.96, 1.06],
    tints: [0xdce3ec, 0xcad3de, 0xe8e4dc, 0xbec7d4, 0xd4d0ca],
    backpackChance: 0.35,
    briefcaseChance: 0.5,
    suitcaseChance: 0.04,
    glassesChance: 0.42,
    hatChance: 0.05,
    scarfChance: 0.22,
    phoneChance: 0.58,
    walkSpeed: [1.15, 1.42],
  },
  office_female: {
    id: 'office_female',
    labelKo: '직장인 여성',
    labelEn: 'Office Worker (F)',
    models: ['character-female-a', 'character-female-b', 'character-female-d'],
    scaleRange: [0.90, 0.99],
    widthScaleRange: [0.92, 1.02],
    tints: [0xf4e8e2, 0xe6e0ec, 0xebebe6, 0xdce4ee, 0xf2e4d8],
    backpackChance: 0.18,
    briefcaseChance: 0.62,
    suitcaseChance: 0.03,
    glassesChance: 0.26,
    hatChance: 0.06,
    scarfChance: 0.34,
    phoneChance: 0.62,
    walkSpeed: [1.1, 1.38],
  },
  student: {
    id: 'student',
    labelKo: '학생',
    labelEn: 'Student',
    models: ['character-male-c', 'character-female-c', 'character-male-a', 'character-female-b'],
    scaleRange: [0.86, 0.95],
    widthScaleRange: [0.92, 1.0],
    tints: [0xdbe6f4, 0xe8ecf4, 0xe0e8de, 0xf0e4e8],
    backpackChance: 0.88,
    briefcaseChance: 0.05,
    suitcaseChance: 0.0,
    glassesChance: 0.38,
    hatChance: 0.18,
    scarfChance: 0.28,
    phoneChance: 0.66,
    walkSpeed: [1.22, 1.5],
  },
  college: {
    id: 'college',
    labelKo: '대학생',
    labelEn: 'College Student',
    models: ['character-male-b', 'character-male-c', 'character-female-b', 'character-female-c'],
    scaleRange: [0.92, 1.02],
    widthScaleRange: [0.94, 1.04],
    tints: [0xf2ece4, 0xe2eaf2, 0xebdfd8, 0xddebe2, 0xf4e4d6, 0xe5e0f0],
    backpackChance: 0.68,
    briefcaseChance: 0.22,
    suitcaseChance: 0.02,
    glassesChance: 0.32,
    hatChance: 0.26,
    scarfChance: 0.25,
    phoneChance: 0.72,
    walkSpeed: [1.2, 1.48],
  },
  casual: {
    id: 'casual',
    labelKo: '일반 승객',
    labelEn: 'Casual Commuter',
    models: [
      'character-male-a', 'character-male-b', 'character-male-c', 'character-male-d',
      'character-female-a', 'character-female-b', 'character-female-c', 'character-female-d',
    ],
    scaleRange: [0.90, 1.02],
    widthScaleRange: [0.94, 1.08],
    tints: [0xffffff, 0xf5ece2, 0xe4edf5, 0xebf2e4, 0xf5e5e8, 0xede8dc],
    backpackChance: 0.34,
    briefcaseChance: 0.28,
    suitcaseChance: 0.04,
    glassesChance: 0.22,
    hatChance: 0.22,
    scarfChance: 0.2,
    phoneChance: 0.52,
    walkSpeed: [1.05, 1.35],
  },
  senior: {
    id: 'senior',
    labelKo: '노년층 승객',
    labelEn: 'Senior Passenger',
    models: ['character-male-d', 'character-female-d', 'character-male-a', 'character-female-a'],
    scaleRange: [0.86, 0.95],
    widthScaleRange: [0.95, 1.05],
    tints: [0xe6dfd6, 0xd8d6d2, 0xe2d8cc, 0xdadce2],
    backpackChance: 0.16,
    briefcaseChance: 0.3,
    suitcaseChance: 0.02,
    glassesChance: 0.55,
    hatChance: 0.38,
    scarfChance: 0.45,
    phoneChance: 0.2,
    walkSpeed: [0.82, 1.04],
  },
  tourist: {
    id: 'tourist',
    labelKo: '여행객',
    labelEn: 'Tourist',
    models: ['character-male-c', 'character-female-c', 'character-male-b', 'character-female-b'],
    scaleRange: [0.92, 1.03],
    widthScaleRange: [0.95, 1.05],
    tints: [0xfff0d8, 0xdcf0f8, 0xf8e2dc, 0xe2f5e6, 0xf4e8fa],
    backpackChance: 0.72,
    briefcaseChance: 0.1,
    suitcaseChance: 0.68,
    glassesChance: 0.3,
    hatChance: 0.42,
    scarfChance: 0.18,
    phoneChance: 0.55,
    walkSpeed: [0.98, 1.24],
  },
  child: {
    id: 'child',
    labelKo: '어린이',
    labelEn: 'Child',
    models: ['character-male-c', 'character-female-c'],
    scaleRange: [0.68, 0.78],
    widthScaleRange: [0.96, 1.04],
    tints: [0xfff2cc, 0xdceeff, 0xffe4ea, 0xe2f7dc],
    backpackChance: 0.65,
    briefcaseChance: 0.0,
    suitcaseChance: 0.0,
    glassesChance: 0.08,
    hatChance: 0.45,
    scarfChance: 0.25,
    phoneChance: 0.12,
    walkSpeed: [1.15, 1.45],
  },
}
