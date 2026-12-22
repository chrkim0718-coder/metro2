/**
 * Seoul Line 2 station metadata extracted from reference network dataset.
 * Includes transfer lines, station structure (underground/elevated/surface),
 * platform layout (island/side/mixed), and official transfer line colors.
 */
export type StationMeta = {
  level: string
  platform: string
  side: 1 | -1
  transfers: string[]
}

export const TRANSFER_COLORS: Record<string, string> = {
  '1': '#0052A4',
  '3': '#EF7C1C',
  '4': '#00A5DE',
  '5': '#996CAC',
  '6': '#CD7C2F',
  '7': '#747F00',
  '8': '#E6186C',
  '9': '#BDB092',
  '성수지선': '#00A84D',
  '신정지선': '#00A84D',
  '신림': '#6789CA',
  '수인분당': '#F5A200',
  '신분당': '#D4003B',
  '경의중앙': '#77C4A3',
  '공항': '#0090D2',
  '우이신설': '#B0CE18',
  'GTX-A': '#9A6292'
}

export function transferLabel(code: string, en = false): string {
  if (/^\d+$/.test(code)) return en ? `Line ${code}` : `${code}호선`
  if (en) {
    const map: Record<string, string> = {
      '성수지선': 'Seongsu Br.',
      '신정지선': 'Sinjeong Br.',
      '신림': 'Sillim',
      '수인분당': 'Suin-Bundang',
      '신분당': 'Shinbundang',
      '경의중앙': 'Gyeongui-Jungang',
      '공항': 'AREX',
      '우이신설': 'Ui-Sinseol'
    }
    return map[code] ?? code
  }
  if (code === '공항') return '공항철도'
  return code.endsWith('선') ? code : code + '선'
}

export function transferShort(code: string): string {
  if (/^\d+$/.test(code)) return code
  const map: Record<string, string> = {
    '성수지선': '성수',
    '신정지선': '신정',
    '신림': '신림',
    '수인분당': '수인',
    '신분당': '신분',
    '경의중앙': '경의',
    '공항': '공항',
    '우이신설': '우이'
  }
  return map[code] ?? code
}

export function levelLabel(level: string, en = false): string {
  if (/^B\d+$/i.test(level)) return en ? `Underground ${level.toUpperCase()}` : `지하 ${level.toUpperCase()}`
  if (!en) return level
  return level === '지하' ? 'Underground' : level === '고가' ? 'Elevated' : level === '지상' ? 'Surface' : level
}

export function platformLabel(platform: string, en = false): string {
  if (!en) return platform
  return platform === '섬식' ? 'Island' : platform === '복합식' ? 'Mixed' : platform === '단선' ? 'Single' : platform === '상대식' ? 'Side' : platform
}

export const STATION_META: Record<string, StationMeta> = {
  "201": {
    "level": "B3",
    "platform": "섬식",
    "side": -1,
    "transfers": [
      "1"
    ]
  },
  "202": {
    "level": "B2",
    "platform": "상대식",
    "side": 1,
    "transfers": []
  },
  "203": {
    "level": "B2",
    "platform": "상대식",
    "side": 1,
    "transfers": [
      "3"
    ]
  },
  "204": {
    "level": "B2",
    "platform": "상대식",
    "side": 1,
    "transfers": [
      "5"
    ]
  },
  "205": {
    "level": "B2",
    "platform": "상대식",
    "side": 1,
    "transfers": [
      "4",
      "5"
    ]
  },
  "206": {
    "level": "B2",
    "platform": "상대식",
    "side": 1,
    "transfers": [
      "6"
    ]
  },
  "207": {
    "level": "B2",
    "platform": "상대식",
    "side": 1,
    "transfers": []
  },
  "208": {
    "level": "B2",
    "platform": "상대식",
    "side": 1,
    "transfers": [
      "5",
      "경의중앙",
      "수인분당"
    ]
  },
  "209": {
    "level": "B2",
    "platform": "상대식",
    "side": 1,
    "transfers": []
  },
  "210": {
    "level": "고가",
    "platform": "상대식",
    "side": 1,
    "transfers": []
  },
  "211": {
    "level": "고가",
    "platform": "복합식",
    "side": 1,
    "transfers": [
      "성수지선"
    ]
  },
  "212": {
    "level": "고가",
    "platform": "상대식",
    "side": 1,
    "transfers": [
      "7"
    ]
  },
  "213": {
    "level": "고가",
    "platform": "상대식",
    "side": 1,
    "transfers": []
  },
  "214": {
    "level": "고가",
    "platform": "상대식",
    "side": 1,
    "transfers": []
  },
  "215": {
    "level": "고가",
    "platform": "상대식",
    "side": 1,
    "transfers": []
  },
  "216": {
    "level": "B2",
    "platform": "상대식",
    "side": 1,
    "transfers": [
      "8"
    ]
  },
  "217": {
    "level": "B2",
    "platform": "상대식",
    "side": 1,
    "transfers": []
  },
  "218": {
    "level": "B2",
    "platform": "상대식",
    "side": 1,
    "transfers": [
      "9"
    ]
  },
  "219": {
    "level": "B2",
    "platform": "섬식",
    "side": -1,
    "transfers": []
  },
  "220": {
    "level": "B2",
    "platform": "상대식",
    "side": 1,
    "transfers": [
      "수인분당"
    ]
  },
  "221": {
    "level": "B3",
    "platform": "상대식",
    "side": 1,
    "transfers": []
  },
  "222": {
    "level": "B2",
    "platform": "상대식",
    "side": 1,
    "transfers": [
      "신분당"
    ]
  },
  "223": {
    "level": "B2",
    "platform": "상대식",
    "side": 1,
    "transfers": [
      "3"
    ]
  },
  "224": {
    "level": "B2",
    "platform": "상대식",
    "side": 1,
    "transfers": []
  },
  "225": {
    "level": "B2",
    "platform": "상대식",
    "side": 1,
    "transfers": []
  },
  "226": {
    "level": "B2",
    "platform": "상대식",
    "side": 1,
    "transfers": [
      "4"
    ]
  },
  "227": {
    "level": "B2",
    "platform": "상대식",
    "side": 1,
    "transfers": []
  },
  "228": {
    "level": "B2",
    "platform": "섬식",
    "side": -1,
    "transfers": []
  },
  "229": {
    "level": "B2",
    "platform": "섬식",
    "side": -1,
    "transfers": []
  },
  "230": {
    "level": "B2",
    "platform": "섬식",
    "side": -1,
    "transfers": [
      "신림"
    ]
  },
  "231": {
    "level": "고가",
    "platform": "상대식",
    "side": 1,
    "transfers": []
  },
  "232": {
    "level": "고가",
    "platform": "상대식",
    "side": 1,
    "transfers": []
  },
  "233": {
    "level": "고가",
    "platform": "상대식",
    "side": 1,
    "transfers": [
      "7"
    ]
  },
  "234": {
    "level": "B2",
    "platform": "복합식",
    "side": -1,
    "transfers": [
      "1",
      "신정지선"
    ]
  },
  "235": {
    "level": "B2",
    "platform": "상대식",
    "side": 1,
    "transfers": []
  },
  "236": {
    "level": "B2",
    "platform": "상대식",
    "side": 1,
    "transfers": [
      "5"
    ]
  },
  "237": {
    "level": "고가",
    "platform": "상대식",
    "side": 1,
    "transfers": [
      "9"
    ]
  },
  "238": {
    "level": "B2",
    "platform": "상대식",
    "side": 1,
    "transfers": [
      "6"
    ]
  },
  "239": {
    "level": "B2",
    "platform": "섬식",
    "side": -1,
    "transfers": [
      "경의중앙",
      "공항"
    ]
  },
  "240": {
    "level": "B2",
    "platform": "상대식",
    "side": 1,
    "transfers": []
  },
  "241": {
    "level": "B2",
    "platform": "섬식",
    "side": -1,
    "transfers": []
  },
  "242": {
    "level": "B2",
    "platform": "상대식",
    "side": 1,
    "transfers": []
  },
  "243": {
    "level": "B3",
    "platform": "섬식",
    "side": -1,
    "transfers": [
      "5"
    ]
  },
  "211-1": {
    "level": "지상",
    "platform": "상대식",
    "side": 1,
    "transfers": []
  },
  "211-2": {
    "level": "지상",
    "platform": "상대식",
    "side": 1,
    "transfers": []
  },
  "211-3": {
    "level": "B2",
    "platform": "상대식",
    "side": 1,
    "transfers": []
  },
  "211-4": {
    "level": "B2",
    "platform": "상대식",
    "side": 1,
    "transfers": [
      "1",
      "우이신설"
    ]
  },
  "234-1": {
    "level": "B3",
    "platform": "상대식",
    "side": 1,
    "transfers": []
  },
  "234-2": {
    "level": "B2",
    "platform": "상대식",
    "side": 1,
    "transfers": []
  },
  "234-3": {
    "level": "B3",
    "platform": "상대식",
    "side": 1,
    "transfers": []
  },
  "234-4": {
    "level": "B5",
    "platform": "단선",
    "side": 1,
    "transfers": [
      "5"
    ]
  }
}

export function getStationMeta(code: string): StationMeta | undefined {
  return STATION_META[code]
}

const LEAD_CONSONANTS = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'
export function koreanInitials(text: string): string {
  return text.replace(/[가-힣]/g, (ch) => LEAD_CONSONANTS[Math.floor((ch.charCodeAt(0) - 0xac00) / 588)])
}
