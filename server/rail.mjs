// Generated from public/data/rail.json by scripts/prepare-feed.mjs.
import stops from './data/stops.json' with { type: 'json' }
export { stops }
export const toei = { A: 'Asakusa', I: 'Mita', S: 'Shinjuku', E: 'Oedo' }
export const metro = {
  G: 'Ginza', M: 'Marunouchi', H: 'Hibiya', T: 'Tozai', C: 'Chiyoda',
  Y: 'Yurakucho', Z: 'Hanzomon', N: 'Namboku', F: 'Fukutoshin',
}
export const toeiLine = new Map(Object.entries(toei).map(([line, name]) => ['odpt.Railway:Toei.' + name, line]))
export const directions = new Map([
  ['Northbound', 1], ['Southbound', -1], ['Eastbound', 1], ['Westbound', -1],
  ['OuterLoop', 1], ['InnerLoop', -1],
])
export const tail = id => typeof id === 'string' ? id.split(/[:.]/).at(-1) : ''
const key = text => tail(text).toLowerCase().replace(/[^a-z0-9]/g, '')
const aliases = {
  meijijingumaeharajuku: 'meijijingumae', nijubashimaemarunouchi: 'nijubashimae',
  oshiageskytree: 'oshiage',
}
const ids = Object.fromEntries(Object.entries(stops).map(([line, list]) =>
  [line, list.map(s => key(s.id || s.en))]))

export function stationIndex(line, id) {
  const slug = key(id)
  return ids[line].indexOf(aliases[slug] || slug)
}

const typeNames = {
  Local: '各駅停車', Express: '急行', LimitedExpress: '特急', Rapid: '快速',
  AccessExpress: 'アクセス特急', RapidLimitedExpress: '快特',
  AirportRapidLimitedExpress: 'エアポート快特', CommuterLimitedExpress: '通勤特急',
  CommuterExpress: '通勤急行', CommuterRapid: '通勤快速', SemiExpress: '準急',
  FLiner: 'Fライナー', THLiner: 'THライナー', STrain: 'S-TRAIN',
}
export function typeName(id) {
  return Object.hasOwn(typeNames, tail(id)) ? typeNames[tail(id)] : '種別不明'
}

const offNetwork = {
  Aoto: '青砥', KeiseiTakasago: '京成高砂', KeiseiSakura: '京成佐倉', KeiseiNarita: '京成成田',
  NaritaAirportTerminal1: '成田空港', HanedaAirportTerminal1and2: '羽田空港第1・第2ターミナル',
  InzaiMakinohara: '印西牧の原', ImbaNihonIdai: '印旛日本医大', ShibayamaChiyoda: '芝山千代田',
  Sogosando: '宗吾参道', Shinagawa: '品川', KanagawaShimmachi: '神奈川新町',
  KanazawaBunko: '金沢文庫', ZushiHayama: '逗子・葉山', Misakiguchi: '三崎口',
  KeikyuKurihama: '京急久里浜', Miurakaigan: '三浦海岸', Sasazuka: '笹塚',
  Hashimoto: '橋本', KeioTamaCenter: '京王多摩センター', Wakabadai: '若葉台',
  Nishiya: '西谷', Ebina: '海老名', Hiyoshi: '日吉', ShinYokohama: '新横浜',
  Shonandai: '湘南台', MusashiKosugi: '武蔵小杉', Yamato: '大和',
}

export function destinationName(line, id, end) {
  const name = tail(id)
  if (Object.hasOwn(offNetwork, name)) return offNetwork[name]
  const index = stationIndex(line, id)
  return stops[line][index < 0 ? end : index].name
}

// The Asakusa line branches into Keikyu at Sengakuji, not Nishi-magome.
export function lineExit(line, dir, id) {
  const index = stationIndex(line, id)
  if (index >= 0) return index
  if (line === 'A' && dir < 0 && typeof id === 'string' && id.startsWith('odpt.Station:Keikyu.')) return 6
  return dir > 0 ? stops[line].length - 1 : 0
}

export function serviceTime(text) {
  const parts = typeof text === 'string' && /^(\d{1,2}):([0-5]\d)(?::([0-5]\d))?$/.exec(text)
  if (!parts || +parts[1] > 26) return null
  const hour = +parts[1]
  return (hour < 3 ? hour + 24 : hour) * 3600 + +parts[2] * 60 + +(parts[3] || 0)
}

// Project minute-resolution timetable events onto increasing times with a
// minimum stop and running time. Equal arrival/departure minutes are common.
export function fitTimes(line, calls) {
  const elapsed = []
  const groups = []
  let minimum = 0
  function event(time, gap) {
    minimum += gap
    const start = elapsed.length
    elapsed.push(minimum)
    const g = { start, sum: time - minimum, n: 1 }
    while (groups.length && groups.at(-1).sum / groups.at(-1).n > g.sum / g.n) {
      const prev = groups.pop()
      g.sum += prev.sum
      g.n += prev.n
      g.start = prev.start
    }
    groups.push(g)
  }
  calls.forEach(({ index, a, d }, i) => {
    const distance = i ? Math.abs(stops[line][index].d - stops[line][calls[i - 1].index].d) : 0
    const travel = i ? Math.ceil(distance / 24 + 12) : 0
    event(a == null ? d - 12 : a + (a === d ? 16 : 40), travel)
    event(d == null ? a + 65 : d + (a === d ? 39 : 12), 18)
  })
  for (const g of groups) {
    for (let i = g.start; i < g.start + g.n; i++) elapsed[i] += Math.round(g.sum / g.n)
  }
  return elapsed
}

export function odptTrip(line, row) {
  if (!Array.isArray(row?.['odpt:trainTimetableObject'])) return null
  const calls = []
  for (const call of row['odpt:trainTimetableObject']) {
    const index = stationIndex(line, call?.['odpt:departureStation'] || call?.['odpt:arrivalStation'])
    if (index < 0) continue
    const a = serviceTime(call['odpt:arrivalTime'])
    const d = serviceTime(call['odpt:departureTime'])
    if (a != null || d != null) calls.push({ index, a, d })
  }
  if (calls.length < 2) return null
  if (line === 'E') {
    calls.forEach((call, i) => {
      if (call.index === 0 && (calls[i - 1] || calls[i + 1]).index > 1) call.index = 28
    })
  }
  const indices = calls.map(c => c.index)
  const end = indices.at(-1)
  const dir = Math.sign(end - indices[0])
  if (!dir || indices.some((n, i) => i && (n - indices[i - 1]) * dir <= 0)) return null
  const number = row['odpt:trainNumber']
  if (typeof number !== 'string' || !/^[a-z0-9_-]{1,24}$/i.test(number)) return null
  return {
    number, indices, times: fitTimes(line, calls),
    type: typeName(row['odpt:trainType']),
    destination: destinationName(line, row['odpt:destinationStation']?.[0], end),
  }
}
