import type {GradeSegment} from './grade.ts'

/**
 * Seoul Metro Line 2 (L2) track grade segments in canonical inner-loop (dir = 1)
 * chainage (0 m = City Hall -> 48,100 m = City Hall).
 *
 * Provenance policy:
 * - Only segments backed by official Seoul Metro as-built longitudinal survey
 *   drawings (종단면도) may be marked `VERIFIED`.
 * - The 8 priority steep-grade sections below reference publicly reported peak
 *   gradient figures (30–35‰ class) and underground/viaduct transition geometry,
 *   applied to realistic partial ramp spans rather than blanket inter-station
 *   lengths. Because exact survey start/end chainages are provisional, they are
 *   marked `ESTIMATED` and structured for drop-in replacement.
 * - Unlisted sections automatically default to 0‰ LEVEL (`ESTIMATED`).
 * - All station platform zones (±110 m around each station center, plus vertical
 *   curve margin) are kept strictly level (0‰).
 */
export const SEOUL_LINE2_GRADES: readonly GradeSegment[] = [
  // 1. 왕십리(5700m, 지하) ~ 한양대(6700m, 지상/반지하) — 지하→지상 진출 오르막 (참고 최대 32‰)
  {
    distanceStart: 5920,
    distanceEnd: 6520,
    gradientPermille: 32,
    elevation: -12.0,
    type: 'UPHILL',
    reliability: 'ESTIMATED',
    section: '왕십리~한양대',
    note: '지하 왕십리역 진출 후 지상 한양대역 방면 오르막 램프 (600m 구간 적용)',
  },

  // 2. 잠실나루(14400m, 지상 고가) ~ 잠실(15400m, 지하) — 지상→지하 진입 내리막 (참고 최대 33‰)
  {
    distanceStart: 14620,
    distanceEnd: 15220,
    gradientPermille: -33,
    elevation: 9.5,
    type: 'DOWNHILL',
    reliability: 'ESTIMATED',
    section: '잠실나루~잠실',
    note: '지상 잠실나루역 출발 후 지하 잠실역 진입 내리막 램프 (600m 구간 적용)',
  },

  // 3. 역삼(20200m, 지하) ~ 강남(20900m, 지하) — 테헤란로 서향 급구배 내리막 (참고 35‰급)
  {
    distanceStart: 20380,
    distanceEnd: 20720,
    gradientPermille: -34,
    elevation: -12.0,
    type: 'DOWNHILL',
    reliability: 'ESTIMATED',
    section: '역삼~강남',
    note: '역삼→강남 지하 급구배 구간 (역사 평탄 구간 제외 340m 적용)',
  },

  // 4. 서초(22700m, 지하) ~ 방배(24400m, 지하) — 서리풀/방배 지형 기복 (참고 35‰급)
  {
    distanceStart: 23000,
    distanceEnd: 23450,
    gradientPermille: -34,
    elevation: -12.0,
    type: 'DOWNHILL',
    reliability: 'ESTIMATED',
    section: '서초~방배',
    note: '서초 출발 후 전반부 급구배 내리막 (450m 구간 적용)',
  },
  {
    distanceStart: 23600,
    distanceEnd: 24050,
    gradientPermille: 22,
    elevation: -27.3,
    type: 'UPHILL',
    reliability: 'ESTIMATED',
    section: '서초~방배',
    note: '방배역 접근 전 후반부 완만한 오르막 (450m 구간 적용)',
  },

  // 5. 사당(25900m, 지하) ~ 낙성대(27600m, 지하) — 관악산 기슭 방면 2단 오르막 (참고 35‰급)
  {
    distanceStart: 26180,
    distanceEnd: 26520,
    gradientPermille: 18,
    elevation: -12.0,
    type: 'UPHILL',
    reliability: 'ESTIMATED',
    section: '사당~낙성대',
    note: '사당 출발 후 초기 완구배 오르막 (340m 구간 적용)',
  },
  {
    distanceStart: 26640,
    distanceEnd: 27160,
    gradientPermille: 34,
    elevation: -5.9,
    type: 'UPHILL',
    reliability: 'ESTIMATED',
    section: '사당~낙성대',
    note: '낙성대 방면 본 급구배 오르막 (520m 구간 적용)',
  },

  // 6. 신림(30700m, 지하) ~ 신대방(32500m, 지상 고가) — 지하→지상 고가 진출 오르막 (참고 최대 32‰)
  {
    distanceStart: 30960,
    distanceEnd: 31640,
    gradientPermille: 32,
    elevation: -12.0,
    type: 'UPHILL',
    reliability: 'ESTIMATED',
    section: '신림~신대방',
    note: '지하 신림역 진출 후 지상 고가 신대방역 방면 오르막 램프 (680m 구간 적용)',
  },

  // 7. 대림(34900m, 지상 고가) ~ 신도림(36700m, 지하) — 지상→지하 진입 내리막 (참고 최대 34‰)
  {
    distanceStart: 35220,
    distanceEnd: 35860,
    gradientPermille: -34,
    elevation: 9.5,
    type: 'DOWNHILL',
    reliability: 'ESTIMATED',
    section: '대림~신도림',
    note: '지상 대림역 출발 후 지하 신도림역 진입 내리막 램프 (640m 구간 적용)',
  },

  // 8. 영등포구청(38700m, 지하) ~ 당산(40100m, 지상 고가) — 지하→지상 고가 진출 오르막 (참고 35‰급)
  {
    distanceStart: 39120,
    distanceEnd: 39740,
    gradientPermille: 34.5,
    elevation: -12.0,
    type: 'UPHILL',
    reliability: 'ESTIMATED',
    section: '영등포구청~당산',
    note: '지하 영등포구청역 진출 후 고가 당산역 방면 급구배 오르막 램프 (620m 구간 적용)',
  },
]

const LINE_GRADES: Readonly<Record<string, readonly GradeSegment[]>> = {
  L2: SEOUL_LINE2_GRADES,
}

/** Return canonical (dir = 1) grade segments for a line code, or null if none are configured. */
export function gradeSegmentsForLine(code: string): readonly GradeSegment[] | null {
  return LINE_GRADES[code] ?? null
}
