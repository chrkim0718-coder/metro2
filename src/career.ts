import type { Dir } from './lines.ts'

export type CareerRankId = 0 | 1 | 2 | 3 | 4 | 5

export interface CareerRank {
  level: CareerRankId
  title: string
  badge: string
  enTitle: string
  minXp: number
  color: string
}

export const CAREER_RANKS: CareerRank[] = [
  { level: 0, title: '수습 기관사', badge: '1급 수습', enTitle: 'Trainee Engineer', minXp: 0, color: '#64748b' },
  { level: 1, title: '신입 기관사', badge: '2급 신입', enTitle: 'Junior Engineer', minXp: 150, color: '#10b981' },
  { level: 2, title: '정규 기관사', badge: '3급 정규', enTitle: 'Line Engineer', minXp: 400, color: '#00a84d' },
  { level: 3, title: '선임 기관사', badge: '4급 선임', enTitle: 'Senior Engineer', minXp: 750, color: '#0ea5e9' },
  { level: 4, title: '주임 기관사', badge: '5급 주임', enTitle: 'Chief Engineer', minXp: 1200, color: '#f59e0b' },
  { level: 5, title: '지도 기관사', badge: '마스터', enTitle: 'Master Instructor', minXp: 1800, color: '#a855f7' },
]

export interface CareerMission {
  id: string
  order: number
  requiredRank: CareerRankId
  difficultyLabel: '입문' | '보통' | '도전' | '어려움' | '고급' | '마스터'
  title: string
  briefing: string
  lineCode: 'L2' | 'L2S' | 'L2J'
  startStationName: string
  dir: Dir
  stopsCount: number
  weather: 'clear' | 'rain' | 'snow'
  light: 'day' | 'dusk' | 'night'
  maxErrorMeters: number
  minComfort: number
  incidentCount: number
  incidentPool: IncidentId[]
  rewardXp: number
}

export type IncidentId = 'drunk' | 'fight' | 'door' | 'medical' | 'smoke'

export interface IncidentOption {
  id: string
  label: string
  isOptimal: boolean
  responseAudio: string
  feedback: string
  scoreDelta: number
  xpBonus: number
}

export interface IncidentSpec {
  id: IncidentId
  code: string
  severity: '경고' | '긴급'
  title: string
  carLabel: string
  summary: string
  image: string
  callAudio: string
  timeoutSec: number
  options: IncidentOption[]
}

export const INCIDENTS: Record<IncidentId, IncidentSpec> = {
  drunk: {
    id: 'drunk',
    code: 'CAB-01',
    severity: '경고',
    title: '객실 취객 소란 · 난동 신고',
    carLabel: '3호차 비상 인터폰',
    summary: '만취 승객이 객실 중앙에서 고함을 지르며 승객들을 위협하고 있습니다.',
    image: '/art/incidents/incident_drunk.webp',
    callAudio: '/audio/career/inc_drunk.mp3',
    timeoutSec: 22,
    options: [
      {
        id: 'security',
        label: '📢 경고 방송 + 🛡️ 다음 역 보안관 출동 요청',
        isOptimal: true,
        responseAudio: '/audio/career/resp_security.mp3',
        feedback: '매뉴얼 완벽 대응! 다음 역 승강장에 지하철 보안관이 배치되었습니다.',
        scoreDelta: 15,
        xpBonus: 45,
      },
      {
        id: 'pa_only',
        label: '📢 객실 경고 안내방송만 송출',
        isOptimal: false,
        responseAudio: '/audio/career/resp_pa_warn.mp3',
        feedback: '안내방송으로 진정시켰으나 현장 보안관 요청이 누락되었습니다.',
        scoreDelta: 5,
        xpBonus: 15,
      },
      {
        id: 'ignore',
        label: '무시하고 그대로 운행 지속',
        isOptimal: false,
        responseAudio: '',
        feedback: '승객 안전 대응 미흡으로 안전 점수가 감점되었습니다.',
        scoreDelta: -20,
        xpBonus: 0,
      },
    ],
  },
  fight: {
    id: 'fight',
    code: 'CAB-02',
    severity: '긴급',
    title: '승객 간 말다툼 · 몸싸움 발생',
    carLabel: '4호차 출입문 부근',
    summary: '출입문 앞에서 승객 두 명이 격렬하게 다투며 비상통화를 눌렀습니다.',
    image: '/art/incidents/incident_fight.webp',
    callAudio: '/audio/career/inc_fight.mp3',
    timeoutSec: 20,
    options: [
      {
        id: 'security',
        label: '🛡️ 보안관 · 역무원 긴급 출동 요청 + 안전 안내방송',
        isOptimal: true,
        responseAudio: '/audio/career/resp_security.mp3',
        feedback: '신속한 보안관 요청과 객실 안내방송으로 안전을 확보했습니다!',
        scoreDelta: 18,
        xpBonus: 55,
      },
      {
        id: 'pa_warn',
        label: '📢 철도안전법 경고 방송 송출',
        isOptimal: false,
        responseAudio: '/audio/career/resp_pa_warn.mp3',
        feedback: '경고 방송은 좋았으나 다음 역 보안관 합류가 필요합니다.',
        scoreDelta: 6,
        xpBonus: 20,
      },
      {
        id: 'ignore',
        label: '다음 역 도착할 때까지 대기',
        isOptimal: false,
        responseAudio: '',
        feedback: '초동 대응 지연으로 민원이 접수되었습니다.',
        scoreDelta: -22,
        xpBonus: 0,
      },
    ],
  },
  door: {
    id: 'door',
    code: 'SYS-03',
    severity: '긴급',
    title: '출입문 비상개방 코크 이상 감지',
    carLabel: '2호차 출입문 센서',
    summary: '주행 중 비상개방 코크 경보가 점등되었습니다. 즉시 감속 및 관제 보고가 필요합니다.',
    image: '/art/incidents/incident_door.webp',
    callAudio: '/audio/career/inc_door.mp3',
    timeoutSec: 20,
    options: [
      {
        id: 'slow_report',
        label: '📻 40km/h 이하 서행 전환 + 종합관제 즉시 보고',
        isOptimal: true,
        responseAudio: '/audio/career/resp_dispatch_ok.mp3',
        feedback: '관제센터 확인 완료! 안전한 서행 진입으로 사고를 예방했습니다.',
        scoreDelta: 20,
        xpBonus: 60,
      },
      {
        id: 'pa_only',
        label: '📢 객실 내 안내방송만 진행',
        isOptimal: false,
        responseAudio: '/audio/career/resp_pa_warn.mp3',
        feedback: '관제 보고가 지연되어 경미한 감점이 발생했습니다.',
        scoreDelta: -5,
        xpBonus: 10,
      },
      {
        id: 'ignore',
        label: '센서 오작동으로 간주하고 고속 주행',
        isOptimal: false,
        responseAudio: '',
        feedback: '안전 수칙 위반! 큰 폭의 안전 점수가 차감되었습니다.',
        scoreDelta: -28,
        xpBonus: 0,
      },
    ],
  },
  medical: {
    id: 'medical',
    code: 'MED-04',
    severity: '긴급',
    title: '객실 내 응급 환자 발생',
    carLabel: '2호차 노약자석 인터폰',
    summary: '어지럼증을 호소하는 승객이 발생했습니다. 부드러운 제동과 119 대기가 필요합니다.',
    image: '/art/incidents/incident_medical.webp',
    callAudio: '/audio/career/inc_medical.mp3',
    timeoutSec: 22,
    options: [
      {
        id: 'call_119',
        label: '🚑 다음 역 119 구급대 · 역무원 대기 요청 (관제 연계)',
        isOptimal: true,
        responseAudio: '/audio/career/resp_medical.mp3',
        feedback: '다음 역 승강장에 119 구급대 배치 완료! 부드럽게 정차하세요.',
        scoreDelta: 20,
        xpBonus: 60,
      },
      {
        id: 'pa_only',
        label: '📢 객실 내 의료진 협조 안내방송만 송출',
        isOptimal: false,
        responseAudio: '/audio/career/resp_security.mp3',
        feedback: '안내방송 외에 다음 역 119 연계 요청이 필수입니다.',
        scoreDelta: 4,
        xpBonus: 15,
      },
      {
        id: 'ignore',
        label: '종착역까지 그대로 운행',
        isOptimal: false,
        responseAudio: '',
        feedback: '응급 환자 구호 조치 미흡으로 크게 감점되었습니다.',
        scoreDelta: -30,
        xpBonus: 0,
      },
    ],
  },
  smoke: {
    id: 'smoke',
    code: 'FIR-05',
    severity: '긴급',
    title: '5호차 미세 연기 · 화재 감지기 경보',
    carLabel: '5호차 천장 감지기',
    summary: '미세 연기가 감지되었습니다. 인접 객실 대피 안내방송 후 다음 역 안전 정차가 필요합니다.',
    image: '/art/incidents/incident_smoke.webp',
    callAudio: '/audio/career/inc_smoke.mp3',
    timeoutSec: 18,
    options: [
      {
        id: 'evac_pa',
        label: '🚨 인접 객실 대피 안내방송 + 다음 역 비상점검 요청',
        isOptimal: true,
        responseAudio: '/audio/career/resp_evac_pa.mp3',
        feedback: '완벽한 비상 대피 안내! 승객들이 침착하게 이동했습니다.',
        scoreDelta: 22,
        xpBonus: 70,
      },
      {
        id: 'dispatch',
        label: '📻 관제센터에만 보고',
        isOptimal: false,
        responseAudio: '/audio/career/resp_dispatch_ok.mp3',
        feedback: '승객 대피 안내방송이 함께 송출되어야 합니다.',
        scoreDelta: 5,
        xpBonus: 20,
      },
      {
        id: 'ignore',
        label: '무시하고 통과 운행',
        isOptimal: false,
        responseAudio: '',
        feedback: '화재 경보 미대응으로 중대 안전 감점이 발생했습니다.',
        scoreDelta: -35,
        xpBonus: 0,
      },
    ],
  },
}

export const CAREER_MISSIONS: CareerMission[] = [
  {
    id: 'm1-trainee',
    order: 1,
    requiredRank: 0,
    difficultyLabel: '입문',
    title: '수습 면허 실기 — 시청 도심 시운전',
    briefing: '맑은 낮 시청역에서 출발해 을지로입구·을지로3가까지 2개 역을 안전하게 정차하세요. 기본 가속과 제동 감각을 익히는 입문 코스입니다.',
    lineCode: 'L2',
    startStationName: '시청',
    dir: 1,
    stopsCount: 2,
    weather: 'clear',
    light: 'day',
    maxErrorMeters: 5.0,
    minComfort: 60,
    incidentCount: 0,
    incidentPool: [],
    rewardXp: 160,
  },
  {
    id: 'm2-junior',
    order: 2,
    requiredRank: 1,
    difficultyLabel: '보통',
    title: '신입 첫 단독 승무 — 강남 테헤란로 완행',
    briefing: '강남역에서 역삼·선릉·삼성까지 3개 역을 정시 운행합니다. 도중 객실 소란 민원이 1건 발생할 수 있으니 침착하게 대응하세요.',
    lineCode: 'L2',
    startStationName: '강남',
    dir: -1,
    stopsCount: 3,
    weather: 'clear',
    light: 'day',
    maxErrorMeters: 3.0,
    minComfort: 70,
    incidentCount: 1,
    incidentPool: ['drunk', 'medical'],
    rewardXp: 260,
  },
  {
    id: 'm3-regular',
    order: 3,
    requiredRank: 2,
    difficultyLabel: '도전',
    title: '정규 기관사 — 홍대·신촌 출근 러시 아워',
    briefing: '승객이 가장 붐비는 홍대입구→신촌→이대→아현 구간입니다. 급제동 없이 승차감을 유지하고 객실 난동에 매뉴얼대로 대처하세요.',
    lineCode: 'L2',
    startStationName: '홍대입구',
    dir: 1,
    stopsCount: 3,
    weather: 'clear',
    light: 'dusk',
    maxErrorMeters: 2.2,
    minComfort: 78,
    incidentCount: 1,
    incidentPool: ['fight', 'drunk', 'door'],
    rewardXp: 360,
  },
  {
    id: 'm4-senior',
    order: 4,
    requiredRank: 3,
    difficultyLabel: '어려움',
    title: '선임 기관사 — 우천 잠실철교 한강 횡단',
    briefing: '비 내리는 한강 지상 구간(건대입구→구의→강변→잠실나루)을 운행합니다. 빗길 제동과 정밀 정차, 긴급 상황에 모두 대비하세요.',
    lineCode: 'L2',
    startStationName: '건대입구',
    dir: 1,
    stopsCount: 3,
    weather: 'rain',
    light: 'dusk',
    maxErrorMeters: 1.5,
    minComfort: 82,
    incidentCount: 2,
    incidentPool: ['door', 'medical', 'fight'],
    rewardXp: 460,
  },
  {
    id: 'm5-chief',
    order: 5,
    requiredRank: 4,
    difficultyLabel: '고급',
    title: '주임 기관사 — 성수지선 야간 정밀 운행',
    briefing: '야간 성수지선(성수→용답→신답→용두) 구간입니다. 어두운 시야 속 돌발 화재/출입문 경보에 침착히 대응하며 정시 도착하세요.',
    lineCode: 'L2S',
    startStationName: '성수',
    dir: 1,
    stopsCount: 3,
    weather: 'snow',
    light: 'night',
    maxErrorMeters: 1.2,
    minComfort: 85,
    incidentCount: 2,
    incidentPool: ['smoke', 'door', 'drunk'],
    rewardXp: 600,
  },
  {
    id: 'm6-master',
    order: 6,
    requiredRank: 5,
    difficultyLabel: '마스터',
    title: '지도 기관사 마스터 — 야간 폭우 당산철교 극한 챌린지',
    briefing: '폭우가 쏟아지는 밤, 당산→합정→홍대입구→신촌 극한 구간입니다. 정지선 ±0.8m 정밀 정차와 연쇄 비상상황을 완벽히 제압하세요!',
    lineCode: 'L2',
    startStationName: '당산',
    dir: 1,
    stopsCount: 3,
    weather: 'rain',
    light: 'night',
    maxErrorMeters: 0.8,
    minComfort: 88,
    incidentCount: 2,
    incidentPool: ['smoke', 'fight', 'medical', 'door'],
    rewardXp: 850,
  },
]

export type MissionGrade = 'S' | 'A' | 'B' | 'C'

export interface CareerRecord {
  driverName: string
  xp: number
  stationsServed: number
  incidentsResolved: number
  completedMissions: Record<string, { grade: MissionGrade; bestScore: number }>
}

const CAREER_STORAGE_KEY = 'seoul2:career:v1'

const DEFAULT_CAREER: CareerRecord = {
  driverName: '김기관사',
  xp: 0,
  stationsServed: 0,
  incidentsResolved: 0,
  completedMissions: {},
}

export function loadCareer(): CareerRecord {
  try {
    const raw = localStorage.getItem(CAREER_STORAGE_KEY)
    if (!raw) return { ...DEFAULT_CAREER, completedMissions: {} }
    const parsed = JSON.parse(raw) as Partial<CareerRecord>
    return {
      ...DEFAULT_CAREER,
      ...parsed,
      completedMissions: parsed.completedMissions ?? {},
    }
  } catch {
    return { ...DEFAULT_CAREER, completedMissions: {} }
  }
}

export function saveCareer(rec: CareerRecord) {
  try {
    localStorage.setItem(CAREER_STORAGE_KEY, JSON.stringify(rec))
  } catch {}
}

export function rankForXp(xp: number): CareerRank {
  let current = CAREER_RANKS[0]
  for (const r of CAREER_RANKS) {
    if (xp >= r.minXp) current = r
  }
  return current
}

export function nextRankForXp(xp: number): CareerRank | null {
  for (const r of CAREER_RANKS) {
    if (xp < r.minXp) return r
  }
  return null
}

export function gradeForScore(score: number): MissionGrade {
  if (score >= 92) return 'S'
  if (score >= 80) return 'A'
  if (score >= 65) return 'B'
  return 'C'
}

export function isMissionUnlocked(mission: CareerMission, rec: CareerRecord): boolean {
  if (mission.order === 1) return true
  const rank = rankForXp(rec.xp)
  if (rank.level >= mission.requiredRank) return true
  const prev = CAREER_MISSIONS.find((m) => m.order === mission.order - 1)
  return prev ? Boolean(rec.completedMissions[prev.id]) : false
}

export interface MissionSummary {
  mission: CareerMission
  passed: boolean
  grade: MissionGrade
  finalScore: number
  avgErrorMeters: number
  avgComfort: number
  incidentsTotal: number
  incidentsHandled: number
  gainedXp: number
  oldRank: CareerRank
  newRank: CareerRank
  promoted: boolean
}
