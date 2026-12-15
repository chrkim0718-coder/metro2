import { toeiLine } from './rail.mjs'

const publicApi = 'https://api-public.odpt.org/api/v4/odpt:'
const catalog = 'https://ckan.odpt.org/dataset/'
const toeiParam = '?odpt:operator=odpt.Operator:Toei'
const metroCodes = new Map([
  ['ginza', 'G'], ['marunouchi', 'M'], ['hibiya', 'H'], ['touzai', 'T'], ['tozai', 'T'],
  ['chiyoda', 'C'], ['yurakucho', 'Y'], ['hanzoumon', 'Z'], ['hanzomon', 'Z'],
  ['nanboku', 'N'], ['namboku', 'N'], ['fukutoshin', 'F'],
])

export async function requestJSON(fetcher, url, limit = 2_000_000) {
  const response = await fetcher(url, {
    signal: AbortSignal.timeout(limit > 2_000_000 ? 12_000 : 4_500),
    // Use the redirect mode supported by the hosted Worker. Reject all
    // non-2xx responses below without ever following a Location header.
    redirect: 'manual', headers: { Accept: 'application/json' },
  })
  if (!response.ok) {
    await response.body?.cancel()
    throw Object.assign(Error('Data source unavailable'), { status: response.status })
  }
  if (!response.body) throw Error('Missing data source body')
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let text = ''
  let bytes = 0
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > limit) {
        await reader.cancel()
        throw Error('Data source exceeded size limit')
      }
      text += decoder.decode(value, { stream:true })
    }
  } finally {
    reader.releaseLock()
  }
  return {
    json: JSON.parse(text + decoder.decode()),
    date: Date.parse(response.headers.get('date')),
  }
}

export function fresh(row, now, age) {
  const generated = Date.parse(row?.['dc:date'])
  const expires = row?.['dct:valid'] ? Date.parse(row['dct:valid']) : Infinity
  return generated <= now + 30_000 && generated > now - age && expires > now
}

// Only decoded public records can cross Worker requests. Reserve the next
// refresh slot before fetching. Other viewers see the last fresh record, or
// a labelled estimate on a cold start, without awaiting another request's I/O.
function source(fetcher, clock, { url, credit, interval, maxAge, decode }) {
  let entry, failed = false, next = 0, generation = 0
  async function refresh(ticket) {
    try {
      const { json, date } = await requestJSON(fetcher, url)
      if (ticket !== generation) return
      const fetchedAt = clock()
      const parsed = decode(json, Number.isFinite(date) ? date : fetchedAt)
      entry = { ...parsed, fetchedAt }
      failed = false
    } catch (error) {
      if (ticket !== generation) return
      failed = true
      // Aggregate failure category only. Never log a feed body, key or request.
      console.warn('Rail feed unavailable', new URL(credit).pathname, error?.status ?? error?.name ?? 'unknown')
      if (error?.status === 429) next = clock() + 5 * 60_000
    }
  }
  return async () => {
    const started = clock()
    if (started >= next) {
      next = started + interval
      await refresh(++generation)
    }
    const now = clock()
    const sourceAt = entry?.sourceAt ?? null
    const fetchedAt = entry?.fetchedAt ?? null
    const stale = failed || sourceAt == null || sourceAt <= now - maxAge || sourceAt > now + 30_000
      || (entry?.expires != null && entry.expires <= now)
    const state = !entry ? 'unavailable' : stale ? 'stale' : 'ok'
    const meta = { state, fetchedAt, sourceAt, url: credit }
    return { meta, rows: state === 'ok' ? entry.rows : [] }
  }
}

function decodeToei(data, date) {
  if (!Array.isArray(data)) throw Error('ODPT schema changed')
  const rows = data.filter(r => toeiLine.has(r?.['odpt:railway']))
  const dates = rows.map(row => Date.parse(row['dc:date'])).filter(Number.isFinite)
  if (rows.length && !dates.length) throw Error('Missing observations')
  const expires = rows.map(row => row['dct:valid'] == null ? Infinity : Date.parse(row['dct:valid']) || 0)
  return { rows, sourceAt: dates.length ? Math.max(...dates) : date,
    expires: expires.length ? Math.max(...expires) : null }
}

function decodeMetro(data, date) {
  const rows = data?.jp?.lines
  if (!Array.isArray(rows) || !rows.some(r => metroCodes.has(r?.name_alpha))) throw Error('No Metro statuses')
  // The page publishes changes, with no per-line time. Last-Modified can be
  // hours old during normal service. The HTTP Date is the confirmation time.
  return { rows, sourceAt: date }
}

export function makeSources(fetcher, clock) {
  const trains = source(fetcher, clock, {
    url: publicApi + 'Train' + toeiParam, credit: catalog + 'r_train_location-toei',
    interval: 30_000, maxAge: 120_000, decode: decodeToei,
  })
  const status = source(fetcher, clock, {
    url: publicApi + 'TrainInformation' + toeiParam, credit: catalog + 'r_train_status-toei',
    interval: 60_000, maxAge: 300_000, decode: decodeToei,
  })
  const metro = source(fetcher, clock, {
    url: 'https://www.tokyometro.jp/library/common/operation/status.json',
    credit: 'https://www.tokyometro.jp/index.html',
    interval: 60_000, maxAge: 360_000, decode: decodeMetro,
  })
  return async () => {
    const [vehicles, service, website] = await Promise.all([trains(), status(), metro()])
    const feeds = {
      toeiTrains: vehicles.meta, toeiStatus: service.meta, metroStatus: website.meta,
      metroTrains: { state: 'disabled', sourceAt: null, fetchedAt: null, url: catalog + 'r_train_gtfs_rt-odpt_train-tokyometro' },
    }
    return { vehicles: vehicles.rows, service: service.rows, website: website.rows, feeds }
  }
}

export function lineStatuses(snapshot, now) {
  const result = {}
  for (const row of snapshot.service) {
    const line = toeiLine.get(row['odpt:railway'])
    if (!line || !fresh(row, now, 300_000)) continue
    const raw = row['odpt:trainInformationText']?.ja
    if (typeof raw !== 'string' || !raw.trim()) continue
    const message = raw.normalize('NFKC').replace(/[<>&\u0000-\u001f]/g, '').trim().slice(0, 240)
    const normal = /15分以上の遅延はありません|通常通り|平常(?:通り|どおり|運転)/.test(message)
    const closed = /運転(?:を)?終了|運行(?:を)?終了/.test(message)
    result[line] = {
      status: closed ? 'unknown' : normal ? 'normal' : 'disrupted',
      text: normal ? '15分以上の遅延情報なし' : message,
      updatedAt: Date.parse(row['dc:date']), source: 'odpt', closed,
      suspended: /全線で?運転を?見合わせ/.test(message) && !/運転を?再開/.test(message),
    }
  }
  for (const row of snapshot.website) {
    const line = metroCodes.get(row?.name_alpha)
    if (!line || typeof row.status_icon !== 'string') continue
    const normal = row.status_icon === 'heijou'
    const closed = row.status_icon === 'shuuryou'
    // Report the operational fact, without reproducing website prose.
    const label = typeof row.status_info === 'string' ? row.status_info : ''
    const incident = [
      '直通運転中止', '運転見合わせ', '運転再開', '一部運休', '運休', '折返し運転',
      'ダイヤ乱れ', '遅延', '遅れ', '運転変更', '運行情報',
    ].find(value => label.includes(value))
    result[line] = {
      status: normal ? 'normal' : !closed && (incident || Number(row.status) > 0) ? 'disrupted' : 'unknown',
      text: normal ? '平常運転' : closed ? '運転終了' : incident || '公式情報を確認',
      updatedAt: snapshot.feeds.metroStatus.sourceAt, source: 'metro', closed,
      suspended: incident === '運転見合わせ' && /全線/.test(String(row.section || row.contents || '')),
    }
  }
  if (result.M) result.Mb = { ...result.M }
  return result
}
