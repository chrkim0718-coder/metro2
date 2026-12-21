import {clamp, mix, smoothstep, type Dir} from './lines.ts'

export type GradeType = 'UPHILL' | 'DOWNHILL' | 'LEVEL'
export type GradeReliability = 'VERIFIED' | 'ESTIMATED'

export interface GradeSegment {
  /** Start position along canonical inner-loop (dir = 1) track in meters */
  distanceStart: number
  /** End position along canonical inner-loop (dir = 1) track in meters */
  distanceEnd: number
  /** Track gradient in permille (‰): + uphill, - downhill, 0 level */
  gradientPermille: number
  /** Track elevation in meters at distanceStart */
  elevation: number
  /** Classification of the gradient */
  type: GradeType
  /** Data reliability: VERIFIED (official survey) or ESTIMATED (provisional) */
  reliability: GradeReliability
  /** Optional section name (e.g. "왕십리~한양대") */
  section?: string
  /** Optional provenance / geometry note */
  note?: string
}

export interface UpcomingGradeChange {
  /** Distance ahead from current position in meters */
  distance: number
  /** Target gradient of the next segment in permille (‰) */
  gradientPermille: number
  /** Classification of the next segment */
  type: GradeType
  /** Reliability of the next segment */
  reliability: GradeReliability
}

export interface GradeSample {
  /** Smoothly interpolated gradient in permille (‰) in travel direction */
  gradientPermille: number
  /** Raw (unsmoothed) segment gradient in permille (‰) in travel direction */
  rawGradientPermille: number
  /** Dimensionless slope tan(theta) = gradientPermille / 1000 */
  slope: number
  /** Elevation in meters at this position */
  elevation: number
  /** Classification of the current gradient */
  type: GradeType
  /** Reliability of the current segment */
  reliability: GradeReliability
  /** Next grade change ahead, or null if none within lookahead */
  nextChange: UpcomingGradeChange | null
}

export interface ForwardProfilePoint {
  /** Distance ahead from current position in meters */
  offset: number
  /** Elevation relative to current train elevation in meters */
  relElevation: number
  /** Interpolated gradient in permille (‰) at this point */
  gradientPermille: number
  type: GradeType
}

export interface ForwardGradeMarker {
  /** Distance ahead from current position in meters */
  offset: number
  /** Relative elevation at this transition point in meters */
  relElevation: number
  /** Gradient of the segment starting at this marker (‰) */
  gradientPermille: number
  type: GradeType
}

export interface ForwardProfile {
  horizon: number
  points: ForwardProfilePoint[]
  markers: ForwardGradeMarker[]
}

/** Standard gravitational acceleration (m/s^2) */
export const GRAVITY = 9.80665

/** Default half-length of vertical transition curve at grade changes (m) */
const MAX_TRANSITION_HALF = 35

/** Threshold below which a gradient is classified as LEVEL (‰) */
export const LEVEL_THRESHOLD_PERMILLE = 0.5

export function classifyGrade(gradientPermille: number, threshold = LEVEL_THRESHOLD_PERMILLE): GradeType {
  if (gradientPermille > threshold) return 'UPHILL'
  if (gradientPermille < -threshold) return 'DOWNHILL'
  return 'LEVEL'
}

/**
 * Gravitational acceleration component along track grade:
 *   a_grade = -g * sin(theta), where tan(theta) = gradientPermille / 1000.
 * Positive gradient (uphill) yields negative acceleration (opposes motion).
 * Negative gradient (downhill) yields positive acceleration (assists motion).
 */
export function gradeAcceleration(gradientPermille: number): number {
  if (gradientPermille === 0) return 0
  const slope = gradientPermille / 1000
  const sinTheta = slope / Math.hypot(1, slope)
  return -GRAVITY * sinTheta
}

/**
 * Directional track grade profile built from canonical (dir = 1) GradeSegments.
 * Fills uncovered spans with 0‰ LEVEL segments and smoothly interpolates across
 * every grade boundary so train physics never experience step discontinuities.
 */
export class GradeProfile {
  readonly dir: Dir
  readonly length: number
  readonly segments: readonly GradeSegment[]
  private readonly boundaries: Float64Array
  private readonly transitionHalf: Float64Array

  constructor(canonicalSegments: readonly GradeSegment[], totalLength: number, dir: Dir) {
    this.dir = dir
    this.length = totalLength

    // 1. Transform segments into travel-direction coordinates & sign
    const oriented: GradeSegment[] = canonicalSegments
      .filter(s => s.distanceEnd > s.distanceStart && s.distanceEnd > 0 && s.distanceStart < totalLength)
      .map(s => {
        const start = clamp(s.distanceStart, 0, totalLength)
        const end = clamp(s.distanceEnd, 0, totalLength)
        if (dir === 1) {
          const elevStart = s.elevation + (start - s.distanceStart) * (s.gradientPermille / 1000)
          return {
            ...s,
            distanceStart: start,
            distanceEnd: end,
            elevation: elevStart,
            type: classifyGrade(s.gradientPermille),
          }
        }
        // Reverse direction (dir === -1): distance mirrors around totalLength, grade sign flips
        const revStart = totalLength - end
        const revEnd = totalLength - start
        const revGrad = s.gradientPermille === 0 ? 0 : -s.gradientPermille
        const elevAtEnd = s.elevation + (end - s.distanceStart) * (s.gradientPermille / 1000)
        return {
          ...s,
          distanceStart: revStart,
          distanceEnd: revEnd,
          gradientPermille: revGrad,
          elevation: elevAtEnd,
          type: classifyGrade(revGrad),
        }
      })
      .sort((a, b) => a.distanceStart - b.distanceStart)

    // 2. Fill uncovered gaps with implicit LEVEL (0‰) segments so [0, totalLength] is partitioned
    const full: GradeSegment[] = []
    let cursor = 0
    let lastElev = oriented.length ? oriented[0].elevation : 0
    for (const seg of oriented) {
      const start = Math.max(cursor, seg.distanceStart)
      if (start > cursor) {
        full.push({
          distanceStart: cursor,
          distanceEnd: start,
          gradientPermille: 0,
          elevation: lastElev,
          type: 'LEVEL',
          reliability: 'ESTIMATED',
        })
      }
      if (seg.distanceEnd > start) {
        const clampedSeg: GradeSegment = start === seg.distanceStart
          ? seg
          : {
              ...seg,
              distanceStart: start,
              elevation: seg.elevation + (start - seg.distanceStart) * (seg.gradientPermille / 1000),
            }
        full.push(clampedSeg)
        lastElev = clampedSeg.elevation + (clampedSeg.distanceEnd - clampedSeg.distanceStart) * (clampedSeg.gradientPermille / 1000)
        cursor = clampedSeg.distanceEnd
      }
    }
    if (cursor < totalLength || full.length === 0) {
      full.push({
        distanceStart: cursor,
        distanceEnd: totalLength,
        gradientPermille: 0,
        elevation: lastElev,
        type: 'LEVEL',
        reliability: 'ESTIMATED',
      })
    }

    this.segments = full
    this.boundaries = new Float64Array(full.length + 1)
    for (let i = 0; i < full.length; i++) this.boundaries[i] = full[i].distanceStart
    this.boundaries[full.length] = full[full.length - 1].distanceEnd

    // 3. Precompute vertical transition half-lengths at each interior boundary
    this.transitionHalf = new Float64Array(full.length + 1)
    for (let i = 1; i < full.length; i++) {
      const prev = full[i - 1]
      const next = full[i]
      if (Math.abs(prev.gradientPermille - next.gradientPermille) < 1e-6) {
        this.transitionHalf[i] = 0
      } else {
        const prevLen = prev.distanceEnd - prev.distanceStart
        const nextLen = next.distanceEnd - next.distanceStart
        this.transitionHalf[i] = Math.min(MAX_TRANSITION_HALF, prevLen * 0.35, nextLen * 0.35)
      }
    }
  }

  private segmentIndex(d: number): number {
    const segs = this.segments
    if (d <= segs[0].distanceStart) return 0
    const last = segs.length - 1
    if (d >= segs[last].distanceEnd) return last
    let lo = 0
    let hi = last
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if (this.boundaries[mid] <= d) lo = mid
      else hi = mid - 1
    }
    return lo
  }

  /** Fast allocation-free interpolated gradient in permille (‰) for the physics loop */
  gradePermilleAt(d: number): number {
    const segs = this.segments
    const i = this.segmentIndex(d)
    const cur = segs[i]

    // Check left boundary transition (entering current segment from previous)
    if (i > 0) {
      const halfL = this.transitionHalf[i]
      if (halfL > 0) {
        const distFromLeft = d - cur.distanceStart
        if (distFromLeft < halfL) {
          const prev = segs[i - 1]
          const t = smoothstep(-halfL, halfL, distFromLeft)
          return mix(prev.gradientPermille, cur.gradientPermille, t)
        }
      }
    }

    // Check right boundary transition (exiting current segment into next)
    if (i + 1 < segs.length) {
      const halfR = this.transitionHalf[i + 1]
      if (halfR > 0) {
        const distToRight = cur.distanceEnd - d
        if (distToRight < halfR) {
          const next = segs[i + 1]
          const t = smoothstep(-halfR, halfR, -distToRight)
          return mix(cur.gradientPermille, next.gradientPermille, t)
        }
      }
    }

    return cur.gradientPermille
  }

  /** Dimensionless slope tan(theta) = gradientPermille / 1000 */
  slopeAt(d: number): number {
    return this.gradePermilleAt(d) / 1000
  }

  /** Approximate track elevation in meters at distance d */
  elevationAt(d: number): number {
    const segs = this.segments
    const i = this.segmentIndex(d)
    const cur = segs[i]
    const clampedD = clamp(d, cur.distanceStart, cur.distanceEnd)
    return cur.elevation + (clampedD - cur.distanceStart) * (cur.gradientPermille / 1000)
  }

  /** Find next upcoming grade change ahead of position d within lookaheadMeters */
  nextChangeAt(d: number, lookaheadMeters = 3000): UpcomingGradeChange | null {
    const segs = this.segments
    const i = this.segmentIndex(d)
    const curGrad = segs[i].gradientPermille
    for (let j = i + 1; j < segs.length; j++) {
      const next = segs[j]
      const dist = next.distanceStart - d
      if (dist > lookaheadMeters) return null
      if (Math.abs(next.gradientPermille - curGrad) >= LEVEL_THRESHOLD_PERMILLE) {
        return {
          distance: Math.max(0, dist),
          gradientPermille: next.gradientPermille,
          type: next.type,
          reliability: next.reliability,
        }
      }
    }
    return null
  }

  /** Full grade snapshot for HUD display */
  sample(d: number, lookaheadMeters = 3000): GradeSample {
    const i = this.segmentIndex(d)
    const seg = this.segments[i]
    const gradientPermille = this.gradePermilleAt(d)
    return {
      gradientPermille,
      rawGradientPermille: seg.gradientPermille,
      slope: gradientPermille / 1000,
      elevation: this.elevationAt(d),
      type: classifyGrade(gradientPermille),
      reliability: seg.reliability,
      nextChange: this.nextChangeAt(d, lookaheadMeters),
    }
  }

  /**
   * Sample the forward track vertical profile over [d, d + horizon] by integrating
   * the smoothly interpolated gradient so the HUD renders a continuous elevation trace.
   */
  forwardProfile(d: number, horizon = 1200, steps = 48): ForwardProfile {
    const clampedHorizon = Math.max(100, horizon)
    const count = Math.max(8, steps)
    const dx = clampedHorizon / count
    const points: ForwardProfilePoint[] = []
    let relElev = 0
    let prevSlope = this.slopeAt(d)

    for (let k = 0; k <= count; k++) {
      const offset = k * dx
      const pos = d + offset
      const g = this.gradePermilleAt(pos)
      const slope = g / 1000
      if (k > 0) {
        relElev += 0.5 * (prevSlope + slope) * dx
      }
      prevSlope = slope
      points.push({
        offset,
        relElevation: relElev,
        gradientPermille: g,
        type: classifyGrade(g),
      })
    }

    // Collect grade change markers within [0, clampedHorizon]
    const markers: ForwardGradeMarker[] = []
    const segs = this.segments
    const startIdx = this.segmentIndex(d)
    for (let j = startIdx + 1; j < segs.length; j++) {
      const prev = segs[j - 1]
      const next = segs[j]
      const offset = next.distanceStart - d
      if (offset > clampedHorizon) break
      if (offset < 0) continue
      if (Math.abs(next.gradientPermille - prev.gradientPermille) < LEVEL_THRESHOLD_PERMILLE) continue
      // Interpolate relative elevation at this marker from the integrated points
      const exactIdx = (offset / clampedHorizon) * count
      const lo = clamp(Math.floor(exactIdx), 0, count)
      const hi = clamp(lo + 1, 0, count)
      const frac = exactIdx - lo
      const mRelElev = mix(points[lo].relElevation, points[hi].relElevation, frac)
      markers.push({
        offset,
        relElevation: mRelElev,
        gradientPermille: next.gradientPermille,
        type: next.type,
      })
    }

    return {horizon: clampedHorizon, points, markers}
  }
}
